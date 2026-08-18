package com.zblog.admin;

import com.zblog.domain.AppToken;
import com.zblog.repo.AppTokenRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

/**
 * 手机管理 App 的令牌认证。
 *
 * 为什么不复用网页后台那套 session：
 *   session 认证依赖浏览器的 cookie jar 和 XSRF-TOKEN cookie，
 *   打包成 APK 后 uni.request 两样都没有。所以 App 单独走 Bearer token，
 *   网页后台仍旧用 session + CSRF，两条通道互不影响。
 */
@Service
public class AppAuthService {

    /** 令牌有效期，到期需要重新登录 */
    private final Duration ttl;

    /** last_used_at 的写入节流：同一令牌一小时内只更新一次，避免每个请求都写库 */
    private static final Duration TOUCH_INTERVAL = Duration.ofHours(1);

    private static final SecureRandom RANDOM = new SecureRandom();

    private final AppTokenRepository tokens;
    private final UserDetailsService users;
    private final PasswordEncoder passwordEncoder;

    public AppAuthService(AppTokenRepository tokens,
                          UserDetailsService users,
                          PasswordEncoder passwordEncoder,
                          @Value("${zblog.app-token-days:90}") int tokenDays) {
        this.tokens = tokens;
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.ttl = Duration.ofDays(tokenDays);
    }

    /** 校验账号密码并签发令牌；明文令牌只在这里返回一次 */
    @Transactional
    public Issued login(String login, String password, String device) {
        if (login == null || login.isEmpty() || password == null || password.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请填写用户名和密码");
        }

        UserDetails user;
        try {
            user = users.loadUserByUsername(login);
        } catch (UsernameNotFoundException e) {
            // 不区分"用户不存在"和"密码错误"，避免账号枚举
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "用户名或密码错误");
        }

        if (!passwordEncoder.matches(password, user.getPassword())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "用户名或密码错误");
        }

        // 账号状态在密码之后才查，顺序和网页端一致：密码本来就填错的人
        // 应该看到"密码错误"，而不是被告知这个账号存在且正在等审核。
        // 用 403 而不是 401 —— 凭据没问题，是这个账号现在不让进。
        if (!user.isAccountNonLocked()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "账号正在等待站长审核，通过后即可登录");
        }
        if (!user.isEnabled()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "账号已被停用，请联系站长");
        }

        // 顺手清掉过期记录，免得这张表越堆越大
        tokens.deleteExpired(Instant.now());

        String raw = randomToken();
        AppToken token = new AppToken();
        token.setTokenHash(sha256(raw));
        token.setLogin(user.getUsername());
        token.setDevice(device == null ? "" : trim(device, 128));
        token.setCreatedAt(Instant.now());
        token.setExpiresAt(Instant.now().plus(ttl));
        tokens.save(token);

        return new Issued(raw, user.getUsername(), token.getExpiresAt());
    }

    /** 校验请求头里的令牌，返回对应登录名；无效或过期返回空 */
    @Transactional
    public Optional<String> verify(String rawToken) {
        if (rawToken == null || rawToken.isEmpty()) return Optional.empty();

        Optional<AppToken> found = tokens.findByTokenHash(sha256(rawToken));
        if (!found.isPresent()) return Optional.empty();

        AppToken token = found.get();
        if (token.getExpiresAt().isBefore(Instant.now())) {
            tokens.delete(token);
            return Optional.empty();
        }

        Instant last = token.getLastUsedAt();
        if (last == null || last.isBefore(Instant.now().minus(TOUCH_INTERVAL))) {
            token.setLastUsedAt(Instant.now());
        }

        return Optional.of(token.getLogin());
    }

    /** 退出登录：只吊销当前这一个令牌，其他设备不受影响 */
    @Transactional
    public void revoke(String rawToken) {
        if (rawToken == null || rawToken.isEmpty()) return;
        tokens.deleteByTokenHash(sha256(rawToken));
    }

    // ── 内部 ────────────────────────────────────────────────

    private static String randomToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String sha256(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                hex.append(Character.forDigit((b >> 4) & 0xF, 16));
                hex.append(Character.forDigit(b & 0xF, 16));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("JVM 不支持 SHA-256", e);
        }
    }

    private static String trim(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max);
    }

    /** 签发结果：明文令牌 + 登录名 + 到期时间 */
    public static class Issued {
        private final String token;
        private final String login;
        private final Instant expiresAt;

        Issued(String token, String login, Instant expiresAt) {
            this.token = token;
            this.login = login;
            this.expiresAt = expiresAt;
        }

        public String getToken()      { return token; }
        public String getLogin()      { return login; }
        public Instant getExpiresAt() { return expiresAt; }
    }
}
