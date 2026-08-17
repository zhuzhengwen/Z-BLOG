package com.zblog.admin;

import org.springframework.web.bind.annotation.*;

import javax.servlet.http.HttpServletRequest;
import java.util.HashMap;
import java.util.Map;

/**
 * 手机管理 App 的登录接口。
 *
 * /api/admin/app/login 在 SecurityConfig 里放行（登录时当然还没有令牌），
 * 其余 /api/admin/** 一律要求已认证。
 */
@RestController
@RequestMapping("/api/admin/app")
public class AppAuthController {

    private final AppAuthService auth;

    public AppAuthController(AppAuthService auth) {
        this.auth = auth;
    }

    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody LoginRequest req) {
        AppAuthService.Issued issued = auth.login(req.getUsername(), req.getPassword(), req.getDevice());

        Map<String, Object> body = new HashMap<>();
        body.put("token", issued.getToken());
        body.put("login", issued.getLogin());
        body.put("expiresAt", issued.getExpiresAt().toString());
        return body;
    }

    @PostMapping("/logout")
    public Map<String, Object> logout(HttpServletRequest request) {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            auth.revoke(header.substring("Bearer ".length()).trim());
        }
        return java.util.Collections.singletonMap("ok", true);
    }

    /** 请求体：用 Bean 而不是 Map，字段拼错时能早点报错 */
    public static class LoginRequest {
        private String username;
        private String password;
        /** 例如 "Xiaomi 14 · Android 15"，只用于展示 */
        private String device;

        public String getUsername()            { return username; }
        public void setUsername(String v)      { this.username = v; }
        public String getPassword()            { return password; }
        public void setPassword(String v)      { this.password = v; }
        public String getDevice()              { return device; }
        public void setDevice(String v)        { this.device = v; }
    }
}
