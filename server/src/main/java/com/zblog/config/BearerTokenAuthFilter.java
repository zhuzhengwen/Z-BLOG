package com.zblog.config;

import com.zblog.admin.AppAuthService;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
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
 * 网页后台的 session 认证因此完全不受影响。
 */
public class BearerTokenAuthFilter extends OncePerRequestFilter {

    private static final String PREFIX = "Bearer ";

    private final AppAuthService auth;

    public BearerTokenAuthFilter(AppAuthService auth) {
        this.auth = auth;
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

        // 已经认证过就别覆盖（例如网页后台的 session）
        if (token != null && SecurityContextHolder.getContext().getAuthentication() == null) {
            Optional<String> login = auth.verify(token);
            if (login.isPresent()) {
                UsernamePasswordAuthenticationToken authn = new UsernamePasswordAuthenticationToken(
                        login.get(), null, AuthorityUtils.createAuthorityList("ROLE_ADMIN"));
                authn.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                SecurityContextHolder.getContext().setAuthentication(authn);
            }
        }

        chain.doFilter(request, response);
    }
}
