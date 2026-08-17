package com.zblog.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zblog.admin.AppAuthService;
import com.zblog.domain.User;
import com.zblog.repo.UserRepository;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.servlet.FilterChain;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/**
 * 后台登录的安全配置。
 *
 * 为什么用 Session 而不是 JWT：
 *   页面和 API 同源，session cookie 由服务端管理且 HttpOnly，JS 读不到；
 *   JWT 存 localStorage 反而给 XSS 留了偷 token 的口子。
 *   单管理员博客没有跨域分发需求，JWT 只是徒增复杂度。
 */
@Configuration
public class SecurityConfig {

    private final ObjectMapper json = new ObjectMapper();

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    /** 只认站长这一个账号，且必须已经设过密码 */
    @Bean
    public UserDetailsService userDetailsService(UserRepository users) {
        return login -> {
            User user = users.findByLogin(login)
                    .orElseThrow(() -> new UsernameNotFoundException("用户不存在: " + login));

            if (!Boolean.TRUE.equals(user.getOwner()) || !StringUtils.hasText(user.getPasswordHash())) {
                // 评论者也在 users 表里，但他们不能登录后台
                throw new UsernameNotFoundException("该账号不可登录后台: " + login);
            }

            return org.springframework.security.core.userdetails.User
                    .withUsername(user.getLogin())
                    .password(user.getPasswordHash())
                    .roles("ADMIN")
                    .build();
        };
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http, AppAuthService appAuth) throws Exception {
        http
                .csrf(csrf -> csrf
                        // withHttpOnlyFalse: 让后台 JS 能读到 XSRF-TOKEN 并回传到请求头
                        .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
                        // 手机 App 走 Bearer token，不带 cookie，也就不存在 CSRF：
                        // 浏览器不会自动附加 Authorization 头，攻击站点伪造不出来。
                        // 只放行带该头的请求，网页后台的 cookie 认证仍受 CSRF 保护。
                        .ignoringRequestMatchers(BearerTokenAuthFilter::hasBearerToken)
                        .ignoringAntMatchers("/api/admin/app/login"))

                .authorizeRequests(auth -> auth
                        // 博客本身完全公开：页面、静态资源、GitHub 兼容只读接口
                        .antMatchers("/", "/index.html", "/photos.html", "/config.js",
                                     "/css/**", "/js/**", "/favicon.ico",
                                     "/uploads/**", "/health").permitAll()
                        .antMatchers("/repos/**", "/users/**", "/search/**").permitAll()
                        // 前台读菜单/相册/站长信息，只读且不含敏感字段
                        .antMatchers(org.springframework.http.HttpMethod.GET, "/api/site/**").permitAll()
                        // 后台页面本身公开（页面自己会判断未登录并显示登录框），
                        // 真正的防线在 /api/admin/** 上
                        .antMatchers("/admin", "/admin/**").permitAll()
                        .antMatchers("/api/admin/login", "/api/admin/csrf").permitAll()
                        // App 登录：此时还没有令牌，必须放行
                        .antMatchers("/api/admin/app/login").permitAll()
                        .antMatchers("/api/admin/**").authenticated()
                        .anyRequest().permitAll())

                .formLogin(form -> form
                        .loginProcessingUrl("/api/admin/login")
                        .successHandler((req, res, authn) -> writeJson(res, HttpStatus.OK,
                                Collections.singletonMap("login", authn.getName())))
                        .failureHandler((req, res, ex) -> writeJson(res, HttpStatus.UNAUTHORIZED,
                                Collections.singletonMap("message", "用户名或密码错误"))))

                .logout(out -> out
                        .logoutUrl("/api/admin/logout")
                        .logoutSuccessHandler((req, res, authn) -> writeJson(res, HttpStatus.OK,
                                Collections.singletonMap("ok", true))))

                .exceptionHandling(ex -> ex
                        // 未登录时返回 401 JSON，而不是跳转登录页 —— 后台是个 JS 应用
                        .authenticationEntryPoint((req, res, e) -> writeJson(res, HttpStatus.UNAUTHORIZED,
                                Collections.singletonMap("message", "未登录"))));

        // 手机 App 的 Bearer token 认证，放在用户名密码过滤器之前
        http.addFilterBefore(new BearerTokenAuthFilter(appAuth), UsernamePasswordAuthenticationFilter.class);

        // CookieCsrfTokenRepository 只在 token 被访问时才写 cookie。
        // 这个过滤器强制每个请求都生成一次，保证前端拿得到 XSRF-TOKEN。
        http.addFilterAfter(new OncePerRequestFilter() {
            @Override
            protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
                    throws javax.servlet.ServletException, IOException {
                CsrfToken token = (CsrfToken) req.getAttribute(CsrfToken.class.getName());
                if (token != null) token.getToken();
                chain.doFilter(req, res);
            }
        }, CsrfFilter.class);

        return http.build();
    }

    private void writeJson(HttpServletResponse res, HttpStatus status, Map<String, ?> body) throws IOException {
        res.setStatus(status.value());
        res.setContentType(MediaType.APPLICATION_JSON_VALUE);
        res.setCharacterEncoding("UTF-8");
        json.writeValue(res.getWriter(), new HashMap<>(body));
    }
}
