package com.zblog.config;

import com.zblog.account.Roles;
import com.zblog.domain.User;
import com.zblog.repo.UserRepository;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.servlet.FilterChain;
import javax.servlet.ServletException;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import javax.servlet.http.HttpSession;
import java.io.IOException;
import java.time.Instant;
import java.util.Optional;

/**
 * 每个请求都回头确认一次「这个账号现在还准不准进来」。
 *
 * 为什么需要它：Spring Security 只在【登录那一刻】查账号状态，之后 session
 * 里揣的是已经建好的 Authentication，没人再回头看库。所以站长在后台点了
 * 「停用」，那个人的标签页照样能发文章、传图，直到 session 自然过期 ——
 * 后台弹的「已停用」其实只对下一次登录成立。
 *
 * 手机 App 那条路更久：BearerTokenAuthFilter 手工组装 Authentication，
 * 绕开了 DaoAuthenticationProvider 的状态检查器，而 UserDetailsService 对
 * 待审/停用的账号是【正常返回】一个 disabled 的 UserDetails、不抛异常的
 * （那是刻意的，见 SecurityConfig 的注释），于是令牌在 TTL 内（默认 90 天）
 * 一直有效。
 *
 * 两条路都收在这一个闸上，而不是各自补一遍：将来再多一条认证通道，
 * 它同样会经过这里。判定失败就清掉认证并作废 session，后面的授权决策
 * 自然按未登录处理，前端拿到 401 会被打回门户。
 */
public class AccountStatusFilter extends OncePerRequestFilter {

    /** 活跃上报节流：距上次上报不足这么久就不写库。App 每 9 秒轮询一次，写库约每分钟 1 次/在线用户。 */
    private static final long PRESENCE_THROTTLE_SECONDS = 45;

    private final UserRepository users;

    public AccountStatusFilter(UserRepository users) {
        this.users = users;
    }

    /**
     * 只管 API。静态资源（页面、css、js、/uploads）本来就是公开的，
     * 为它们每个请求查一次库纯属浪费 —— 真正的防线在 /api/** 上。
     */
    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith("/api/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {

        Authentication authn = SecurityContextHolder.getContext().getAuthentication();

        if (isRealUser(authn) && !stillAllowed(authn.getName())) {
            SecurityContextHolder.clearContext();
            // session 一并作废，否则下一个请求还会带着同一个已失效的身份回来
            HttpSession session = request.getSession(false);
            if (session != null) session.invalidate();
        }

        chain.doFilter(request, response);
    }

    /** 匿名认证的 principal 是字符串 anonymousUser，不是真用户 */
    private static boolean isRealUser(Authentication authn) {
        if (authn == null || !authn.isAuthenticated()) return false;
        String name = authn.getName();
        return StringUtils.hasText(name) && !"anonymousUser".equals(name);
    }

    /**
     * 账号行还在、还设着密码、状态是 active。
     *
     * 站长【无条件】放行：这个闸的代价是不对称的 —— 误放一个已停用的普通
     * 用户几分钟，和把唯一的站长锁在自己站外面，不是一个量级的事故。
     * 和 Roles#effectiveRole 用 is_owner 兜底是同一个理由。
     */
    private boolean stillAllowed(String login) {
        Optional<User> found = users.findByLogin(login);
        if (!found.isPresent()) return false;

        User user = found.get();
        boolean allowed = Boolean.TRUE.equals(user.getOwner())
                || (StringUtils.hasText(user.getPasswordHash()) && Roles.ACTIVE.equals(user.getStatus()));

        // 放行的请求顺手上报活跃时间（节流写库，不动 updated_at），通讯录据此显示在线状态。
        // 失败不影响放行判定：网络状态是锦上添花，别为它挡住正常请求。
        if (allowed) reportSeen(user.getId());
        return allowed;
    }

    private void reportSeen(Long userId) {
        try {
            Instant now = Instant.now();
            users.touchLastSeen(userId, now, now.minusSeconds(PRESENCE_THROTTLE_SECONDS));
        } catch (RuntimeException ignore) {
            // 上报失败静默：下一次请求还会再试
        }
    }
}
