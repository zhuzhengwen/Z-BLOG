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
 * 现查还顺带让「站长在后台把某个账号停用」立刻对已签发的令牌生效。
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

        // 已经认证过就别覆盖（例如网页端的 session）
        if (token != null && SecurityContextHolder.getContext().getAuthentication() == null) {
            Optional<String> login = auth.verify(token);
            if (login.isPresent()) {
                try {
                    UserDetails details = users.loadUserByUsername(login.get());
                    UsernamePasswordAuthenticationToken authn = new UsernamePasswordAuthenticationToken(
                            details.getUsername(), null, details.getAuthorities());
                    authn.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    SecurityContextHolder.getContext().setAuthentication(authn);
                } catch (UsernameNotFoundException e) {
                    // 账号在签发之后被删了或被停用：当作没带令牌，走未登录分支
                    SecurityContextHolder.clearContext();
                }
            }
        }

        chain.doFilter(request, response);
    }
}
