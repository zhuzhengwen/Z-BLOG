package com.zblog.account;

import com.zblog.domain.User;
import com.zblog.repo.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 注册、当前登录者、以及自己改自己的资料。
 *
 * 登录本身不在这里 —— 那条路走 Spring Security 的 formLogin（见 SecurityConfig），
 * 账号能不能登录由那边的 UserDetailsService 判定。站长的审核动作见 UserAdminService。
 */
@Service
@Transactional(readOnly = true)
public class AccountService {

    /** 和后台改密码的下限保持一致 */
    private static final int MIN_PASSWORD = 6;

    /** 用户名同时是 URL 的一段（/u/{login}），所以只收这几类字符 */
    private static final Pattern LOGIN = Pattern.compile("[a-z0-9][a-z0-9_-]{2,31}");

    /** 明显不该被人抢注的名字 */
    private static final Set<String> RESERVED = new HashSet<String>(Arrays.asList(
            "admin", "administrator", "root", "system", "api", "auth", "login", "logout",
            "register", "me", "owner", "static", "assets", "uploads", "null", "undefined"));

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final PortalSettings portal;

    public AccountService(UserRepository users, PasswordEncoder passwordEncoder, PortalSettings portal) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.portal = portal;
    }

    /**
     * 自助注册。落库即为 pending，站长在后台批准之后才能登录。
     *
     * 用户名撞车直接返回 409，刻意不做「不暴露账号是否存在」那一套：
     * 用户名是公开的（文章作者名就是它），藏不住，藏了反而让人反复试。
     */
    @Transactional
    public AccountDto register(String login, String password, String name) {
        // 关掉注册时，前端会把入口藏起来，但藏起来的入口 curl 一下照样能打 ——
        // 真正的开关必须在这里。
        if (!portal.allowRegister()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "本站暂不开放注册");
        }
        // 自助注册落库即 pending，等站长审核
        return createUser(login, password, name, Roles.PENDING);
    }

    /**
     * 校验并落库一个新账号。register 和后台手动新建共用这一份 ——
     * 校验规则（用户名格式、保留字、密码长度、撞车）只有一处，两条路径不会跑偏。
     *
     * 【不】在这里判断 allowRegister：那是自助注册的闸，register 自己先拦。
     * 站长在后台手动建号本就不受那个开关约束。status 由调用方给：
     * 注册用 pending，站长手建用 active（他亲手建的，不必再走一遍自审）。
     */
    @Transactional
    public AccountDto createUser(String login, String password, String name, String status) {
        String id = normalizeLogin(login);

        if (!LOGIN.matcher(id).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "用户名只能用小写字母、数字、下划线和连字符，3~32 位，且需以字母或数字开头");
        }
        if (RESERVED.contains(id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "这个用户名被系统占用了，换一个吧");
        }
        if (password == null || password.length() < MIN_PASSWORD) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "密码至少 " + MIN_PASSWORD + " 位");
        }
        if (users.findByLogin(id).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "这个用户名已经被注册了");
        }

        User user = new User();
        user.setLogin(id);
        user.setName(StringUtils.hasText(name) ? name.trim() : id);
        user.setPasswordHash(passwordEncoder.encode(password));
        user.setRole(Roles.READER);
        user.setStatus(Roles.ACTIVE.equals(status) || Roles.REJECTED.equals(status) ? status : Roles.PENDING);
        user.setOwner(false);
        user.setCreatedAt(Instant.now());
        user.setUpdatedAt(Instant.now());

        return AccountDto.of(users.save(user));
    }

    /** 未登录返回空；登录了但用户行被删了也返回空 */
    public Optional<User> currentUser() {
        Authentication authn = SecurityContextHolder.getContext().getAuthentication();
        if (authn == null || !authn.isAuthenticated()) return Optional.empty();

        String name = authn.getName();
        // 匿名认证的 principal 是字符串 anonymousUser，不是真用户
        if (!StringUtils.hasText(name) || "anonymousUser".equals(name)) return Optional.empty();

        return users.findByLogin(name);
    }

    /** 要求已登录，否则 401 —— 给 /api/me/** 那类接口兜底 */
    public User requireUser() {
        return currentUser().orElseThrow(
                () -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "未登录"));
    }

    public Optional<AccountDto> me() {
        return currentUser().map(AccountDto::of);
    }

    /** 站长那一行；站还没初始化过时可能不存在 */
    public Optional<User> siteOwner() {
        return users.findFirstByOwnerTrue();
    }

    /** 单张个人照片 URL 上限长度，以及一次最多几张 */
    private static final int PHOTO_URL_MAX = 512;
    private static final int PHOTO_MAX = 12;

    /** 门户那条 /api/auth/me 只改这三项，包成 patch 走统一入口 */
    @Transactional
    public AccountDto updateSelf(String name, String bio, String avatarUrl) {
        SelfProfileUpdate p = new SelfProfileUpdate();
        p.setName(name);
        p.setBio(bio);
        p.setAvatarUrl(avatarUrl);
        return AccountDto.of(updateSelf(p));
    }

    /**
     * 自己改自己的资料。字段传 null 表示不改这一项，传空串（photos 传空数组）表示清空。
     *
     * 除头像/昵称/简介外，blog（网站）、location、coverUrl（朋友圈背景墙）以及
     * school/company/jobTitle/hobbies/photos 都在这里统一落库 —— 注册用户空间的
     * 「关于我」就靠这些字段渲染，每个人都能改自己的，不再共用站长那张搭建页。
     */
    @Transactional
    public User updateSelf(SelfProfileUpdate p) {
        User user = requireUser();
        if (p == null) return user;

        if (StringUtils.hasText(p.getName())) user.setName(p.getName().trim());
        if (p.getBio() != null) user.setBio(trimTo(p.getBio(), 512));
        if (p.getAvatarUrl() != null) user.setAvatarUrl(p.getAvatarUrl().trim());
        if (p.getBlog() != null) user.setBlog(trimTo(p.getBlog(), 255));
        if (p.getLocation() != null) user.setLocation(trimTo(p.getLocation(), 128));
        if (p.getCoverUrl() != null) user.setCoverUrl(p.getCoverUrl().trim());
        if (p.getSchool() != null) user.setSchool(trimTo(p.getSchool(), 128));
        if (p.getCompany() != null) user.setCompany(trimTo(p.getCompany(), 128));
        if (p.getJobTitle() != null) user.setJobTitle(trimTo(p.getJobTitle(), 128));
        if (p.getHobbies() != null) user.setHobbies(trimTo(p.getHobbies(), 255));
        if (p.getPhotos() != null) user.setPhotos(joinPhotos(p.getPhotos()));

        return users.save(user);
    }

    private static String trimTo(String raw, int max) {
        String v = raw == null ? "" : raw.trim();
        return v.length() > max ? v.substring(0, max) : v;
    }

    /** 照片列表 → 换行分隔的一段文本：去空、逐条限长、最多 PHOTO_MAX 张 */
    private static String joinPhotos(List<String> urls) {
        StringBuilder sb = new StringBuilder();
        int n = 0;
        for (String raw : urls) {
            if (n >= PHOTO_MAX) break;
            String u = raw == null ? "" : raw.trim();
            if (u.isEmpty()) continue;
            if (u.length() > PHOTO_URL_MAX) u = u.substring(0, PHOTO_URL_MAX);
            if (sb.length() > 0) sb.append('\n');
            sb.append(u);
            n++;
        }
        return sb.toString();
    }

    @Transactional
    public void changePassword(String oldPassword, String newPassword) {
        User user = requireUser();

        if (!StringUtils.hasText(user.getPasswordHash())
                || !passwordEncoder.matches(oldPassword == null ? "" : oldPassword, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "原密码不正确");
        }
        if (newPassword == null || newPassword.length() < MIN_PASSWORD) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "新密码至少 " + MIN_PASSWORD + " 位");
        }

        user.setPasswordHash(passwordEncoder.encode(newPassword));
        users.save(user);
    }

    static String normalizeLogin(String raw) {
        return raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
    }
}
