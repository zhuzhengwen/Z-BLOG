package com.zblog.config;

import com.zblog.admin.AppAuthService;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.servlet.FilterChain;
import javax.servlet.ServletException;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Optional;

/**
 * 认出手机 App 带来的 Authorization: Bearer &lt;token&gt;。
 *
 * 没带头、或令牌无效时什么都不做 —— 交给后面的过滤器按未登录处理，
 * 网页那套 session 认证因此完全不受影响。
 *
 * 权限从 UserDetailsService 现查，而不是固定发 ROLE_ADMIN：
 * 门户开放注册之后，普通用户也能签出令牌，写死 ADMIN 就是把后台白送出去。
 *
 * 【注意】这里手工组装 Authentication，等于绕开了 DaoAuthenticationProvider
 * 的账号状态检查器，而 UserDetailsService 对待审/停用的账号是正常返回一个
 * disabled 的 UserDetails、不抛异常的。所以「停用立刻生效」不是在这里实现的
 * —— 那件事归 AccountStatusFilter 管，它排在本过滤器之后统一复查。
 * 别把状态判断再往这里塞一份：两处判断迟早跑偏。
 */
public class BearerTokenAuthFilter extends OncePerRequestFilter {

    private static final String PREFIX = "Bearer ";

    private final AppAuthService auth;
    private final UserDetailsService users;

    public BearerTokenAuthFilter(AppAuthService auth, UserDetailsService users) {
        this.auth = auth;
        this.users = users;
    }

    /** 从请求头里取出明文令牌，没有则返回 null */
    static String tokenOf(HttpServletRequest request) {
        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith(PREFIX)) return null;
        String token = header.substring(PREFIX.length()).trim();
        return token.isEmpty() ? null : token;
    }

    /** 供 SecurityConfig 当 RequestMatcher 用：带 Bearer 头的请求跳过 CSRF */
    public static boolean hasBearerToken(HttpServletRequest request) {
        return tokenOf(request) != null;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {

        String token = tokenOf(request);

        // 带 Bearer 头的请求：令牌是唯一身份来源，直接覆盖 SecurityContext。
        //
        // 之前这里写着「已经认证过就别覆盖」，本意是让网页 session 走 session、
        // App 走 token 互不干扰。但只要 App 用的 WebView 之前留下过 JSESSIONID
        // Cookie（H5 端 uni.request 默认带 Cookie），SecurityContextPersistenceFilter
        // 会在这个过滤器之前把 session 里的身份恢复出来 —— 于是 App 退出登录（只
        // 吊销了 token）、再用另一个账号登录（拿到新 token）时，请求仍然会被
        // session 里的旧身份接管，出现「明明登录成了 B，实际操作还是站长 A」。
        //
        // 修正：App 请求带 Bearer 就以 Bearer 为准；无效令牌一律清空上下文，
        // 免得半吊子请求（登录已失效但 session 还在）继续冒充旧用户。
        if (token != null) {
            Optional<String> login = auth.verify(token);
            if (login.isPresent()) {
                try {
                    UserDetails details = users.loadUserByUsername(login.get());
                    UsernamePasswordAuthenticationToken authn = new UsernamePasswordAuthenticationToken(
                            details.getUsername(), null, details.getAuthorities());
                    authn.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    SecurityContextHolder.clearContext();
                    SecurityContextHolder.getContext().setAuthentication(authn);
                } catch (UsernameNotFoundException e) {
                    // 账号在签发之后被删了或被停用：当作没带令牌，走未登录分支
                    SecurityContextHolder.clearContext();
                }
            } else {
                // 令牌无效或过期：确保不残留任何身份，避免旧 session 顶包
                SecurityContextHolder.clearContext();
            }
        }

        chain.doFilter(request, response);
    }
}
