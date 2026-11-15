package com.zblog.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zblog.account.Roles;
import com.zblog.admin.AppAuthService;
import com.zblog.domain.User;
import com.zblog.repo.UserRepository;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.LockedException;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.context.HttpRequestResponseHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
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
 * 登录与授权。
 *
 * 为什么用 Session 而不是 JWT：
 *   页面和 API 同源，session cookie 由服务端管理且 HttpOnly，JS 读不到；
 *   JWT 存 localStorage 反而给 XSS 留了偷 token 的口子。
 *   跨域分发的需求这里没有，JWT 只是徒增复杂度。
 *
 * 门户化之后这里有两处关键变化：
 *   1. 能登录的不再只有站长。任何设过密码且 status='active' 的账号都能进来，
 *      拿到的权限按 role 分：站长 ROLE_ADMIN + ROLE_USER，注册用户只有 ROLE_USER。
 *   2. /api/admin/** 因此必须从 authenticated() 收紧到 hasRole('ADMIN')。
 *      放开注册却忘了这一步，等于把后台送给每一个注册用户。
 */
@Configuration
public class SecurityConfig {

    private final ObjectMapper json = new ObjectMapper();

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    /**
     * 谁能登录、登录后拿什么权限。
     *
     * 没有密码哈希的当作账号不存在 —— 评论作者就属于这一类，他们从没注册过。
     *
     * 待审核和已停用【不在这里抛异常】，而是把 locked / disabled 标记打在
     * UserDetails 上，交给 DaoAuthenticationProvider 的状态检查器去抛。
     * 两个原因：
     *   一是在这里抛，异常会被 provider 包进 InternalAuthenticationServiceException，
     *     failureHandler 拿到的类型对不上，只能退回"用户名或密码错误"；
     *   二是框架的检查发生在密码校验【之后】，密码本来就填错的人会看到
     *     "密码错误"而不是"等待审核"，后者等于确认了这个账号存在。
     */
    @Bean
    public UserDetailsService userDetailsService(UserRepository users) {
        return login -> {
            User user = users.findByLogin(login)
                    .orElseThrow(() -> new UsernameNotFoundException("用户不存在: " + login));

            if (!StringUtils.hasText(user.getPasswordHash())) {
                throw new UsernameNotFoundException("该账号没有设置密码: " + login);
            }

            boolean pending = Roles.PENDING.equals(user.getStatus());
            boolean active = Roles.ACTIVE.equals(user.getStatus());

            return org.springframework.security.core.userdetails.User
                    .withUsername(user.getLogin())
                    .password(user.getPasswordHash())
                    .authorities(Roles.authoritiesOf(Roles.effectiveRole(user)))
                    .accountLocked(pending)
                    .disabled(!active && !pending)
                    .build();
        };
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http,
                                           AppAuthService appAuth,
                                           UserDetailsService userDetails,
                                           UserRepository users) throws Exception {
        http
                // 同源 App 网页版会附带浏览器 Cookie。Bearer 身份只用于当前请求。
                .securityContext(context -> context.securityContextRepository(new HttpSessionSecurityContextRepository() {
                    @Override
                    public SecurityContext loadContext(HttpRequestResponseHolder holder) {
                        return BearerTokenAuthFilter.hasBearerToken(holder.getRequest())
                                ? SecurityContextHolder.createEmptyContext() : super.loadContext(holder);
                    }

                    @Override
                    public void saveContext(SecurityContext securityContext, HttpServletRequest request,
                                            HttpServletResponse response) {
                        if (!BearerTokenAuthFilter.hasBearerToken(request)) {
                            super.saveContext(securityContext, request, response);
                        }
                    }
                }))
                .csrf(csrf -> csrf
                        // withHttpOnlyFalse: 让前端 JS 能读到 XSRF-TOKEN 并回传到请求头
                        .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
                        // 手机 App 走 Bearer token，不带 cookie，也就不存在 CSRF：
                        // 浏览器不会自动附加 Authorization 头，攻击站点伪造不出来。
                        .ignoringRequestMatchers(BearerTokenAuthFilter::hasBearerToken)
                        // 注册与 App 登录都是「还没有身份」时发起的：App 原生端没有
                        // cookie jar、拿不到 XSRF-TOKEN，强求 CSRF 令牌会让注册直接 403。
                        // 这两条都不代表任何已登录用户行事，豁免 CSRF 是安全的。
                        .ignoringAntMatchers("/api/admin/app/login", "/api/auth/register"))

                .authorizeRequests(auth -> auth
                        // 门户与各应用的页面、静态资源，全部公开
                        .antMatchers("/", "/index.html", "/blog.html", "/photos.html", "/me.html",
                                     "/config.js", "/css/**", "/js/**", "/favicon.ico",
                                     "/uploads/**", "/health").permitAll()
                        // 前台读文章、评论、标签，只读
                        .antMatchers(org.springframework.http.HttpMethod.GET,
                                     "/api/posts/**", "/api/labels", "/api/health").permitAll()
                        // 前台读应用/菜单/相册/站长信息，只读且不含敏感字段
                        .antMatchers(org.springframework.http.HttpMethod.GET, "/api/site/**").permitAll()
                        // 后台页面本身公开（页面自己会判断未登录并显示登录框），
                        // 真正的防线在 /api/admin/** 上
                        .antMatchers("/admin", "/admin/**").permitAll()
                        // 登录、注册、看自己是谁：此时当然还没有身份
                        .antMatchers("/api/admin/login", "/api/admin/csrf",
                                     "/api/admin/app/login").permitAll()
                        .antMatchers("/api/auth/register").permitAll()
                        .antMatchers(org.springframework.http.HttpMethod.GET, "/api/auth/me").permitAll()
                        // 改自己的资料要先是"自己"
                        .antMatchers("/api/auth/**").authenticated()
                        // 家庭数据与照片必须登录；具体家庭成员权限由 FamilyService 校验。
                        .antMatchers("/api/family/**").hasRole("USER")
                        // 管自己空间里的内容：任何登录用户
                        .antMatchers("/api/me/**").hasRole("USER")
                        // 站点配置：只有站长。放开注册后这里绝不能再是 authenticated()
                        .antMatchers("/api/admin/**").hasRole("ADMIN")
                        .anyRequest().permitAll())

                .formLogin(form -> form
                        .loginProcessingUrl("/api/admin/login")
                        .successHandler((req, res, authn) -> {
                            Map<String, Object> body = new HashMap<>();
                            body.put("login", authn.getName());
                            body.put("owner", hasRole(authn.getAuthorities(), Roles.ROLE_ADMIN));
                            writeJson(res, HttpStatus.OK, body);
                        })
                        .failureHandler((req, res, ex) -> writeJson(res, HttpStatus.UNAUTHORIZED,
                                Collections.singletonMap("message", loginFailureMessage(ex)))))

                .logout(out -> out
                        .logoutUrl("/api/admin/logout")
                        .logoutSuccessHandler((req, res, authn) -> writeJson(res, HttpStatus.OK,
                                Collections.singletonMap("ok", true))))

                .exceptionHandling(ex -> ex
                        // 未登录时返回 401 JSON，而不是跳转登录页 —— 前台是个 JS 应用
                        .authenticationEntryPoint((req, res, e) -> writeJson(res, HttpStatus.UNAUTHORIZED,
                                Collections.singletonMap("message", "未登录")))
                        // 登录了但权限不够（注册用户敲 /api/admin/**）要说清楚，
                        // 否则前端会当成 session 过期，把人踢回登录页反复循环
                        .accessDeniedHandler((req, res, e) -> writeJson(res, HttpStatus.FORBIDDEN,
                                Collections.singletonMap("message", "没有权限"))));

        // 手机 App 的 Bearer token 认证，放在用户名密码过滤器之前
        http.addFilterBefore(new BearerTokenAuthFilter(appAuth, userDetails),
                UsernamePasswordAuthenticationFilter.class);

        // 账号状态复查，必须排在【两条认证通道之后】—— session 的身份由更早的
        // SecurityContextPersistenceFilter 恢复，Bearer 的由上面那个过滤器装上，
        // 到这里两者都已就位。停用一个账号能立刻生效全靠它，理由见类注释。
        http.addFilterAfter(new AccountStatusFilter(users),
                UsernamePasswordAuthenticationFilter.class);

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

    /**
     * 登录失败给什么话。
     *
     * 待审核和已停用如实说：账号确实存在，含糊成"密码错误"只会让人一遍遍重试
     * 同一个正确的密码。其余情况一律同一句，不区分"用户不存在"和"密码不对"，
     * 免得成为账号枚举的探针。异常类型由框架的状态检查器给出，消息是英文的，
     * 所以这里换成自己的话。
     */
    static String loginFailureMessage(Exception ex) {
        if (ex instanceof LockedException) return "账号正在等待站长审核，通过后即可登录";
        if (ex instanceof DisabledException) return "账号已被停用，请联系站长";
        return "用户名或密码错误";
    }

    private static boolean hasRole(java.util.Collection<? extends GrantedAuthority> authorities, String role) {
        if (authorities == null) return false;
        for (GrantedAuthority a : authorities) {
            if (role.equals(a.getAuthority())) return true;
        }
        return false;
    }

    private void writeJson(HttpServletResponse res, HttpStatus status, Map<String, ?> body) throws IOException {
        res.setStatus(status.value());
        res.setContentType(MediaType.APPLICATION_JSON_VALUE);
        res.setCharacterEncoding("UTF-8");
        json.writeValue(res.getWriter(), new HashMap<>(body));
    }
}
