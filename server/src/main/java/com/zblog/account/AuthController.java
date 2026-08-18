package com.zblog.account;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/**
 * 门户「我的」用的账号接口。
 *
 * 登录和登出不在这里：那两条走 Spring Security 的 formLogin/logout，
 * URL 是 /api/admin/login 与 /api/admin/logout（见 SecurityConfig）。
 * 名字里带 admin 是历史包袱 —— 那会儿只有站长能登录 —— 现在所有人共用同一条，
 * 改 URL 会连带动后台页面和手机 App，不值得。
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AccountService accounts;

    public AuthController(AccountService accounts) {
        this.accounts = accounts;
    }

    /**
     * 当前登录者。未登录返回 200 加 login=null，而不是 401 ——
     * 门户每次打开都会调它决定显示「登录」还是头像，
     * 返回 401 会让控制台一片红，也会撞上前端的全局未登录处理。
     */
    @GetMapping("/me")
    public Map<String, Object> me() {
        Map<String, Object> body = new HashMap<String, Object>();
        AccountDto dto = accounts.me().orElse(null);
        body.put("login", dto == null ? null : dto.getLogin());
        if (dto != null) body.put("user", dto);
        return body;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> register(@RequestBody RegisterRequest req) {
        AccountDto created = accounts.register(req.getLogin(), req.getPassword(), req.getName());

        Map<String, Object> body = new HashMap<String, Object>();
        body.put("user", created);
        // 注册完还登不进去，这句话前端要原样显示给用户
        body.put("message", "注册成功，等站长审核通过后就能登录了");
        return body;
    }

    @PutMapping("/me")
    public AccountDto updateMe(@RequestBody ProfileRequest req) {
        return accounts.updateSelf(req.getName(), req.getBio(), req.getAvatarUrl());
    }

    @PostMapping("/me/password")
    public Map<String, Object> changePassword(@RequestBody PasswordRequest req) {
        accounts.changePassword(req.getOldPassword(), req.getNewPassword());
        return Collections.<String, Object>singletonMap("ok", Boolean.TRUE);
    }

    public static class RegisterRequest {
        private String login;
        private String password;
        private String name;

        public String getLogin()          { return login; }
        public void setLogin(String v)    { this.login = v; }
        public String getPassword()       { return password; }
        public void setPassword(String v) { this.password = v; }
        public String getName()           { return name; }
        public void setName(String v)     { this.name = v; }
    }

    public static class ProfileRequest {
        private String name;
        private String bio;
        private String avatarUrl;

        public String getName()            { return name; }
        public void setName(String v)      { this.name = v; }
        public String getBio()             { return bio; }
        public void setBio(String v)       { this.bio = v; }
        public String getAvatarUrl()       { return avatarUrl; }
        public void setAvatarUrl(String v) { this.avatarUrl = v; }
    }

    public static class PasswordRequest {
        private String oldPassword;
        private String newPassword;

        public String getOldPassword()       { return oldPassword; }
        public void setOldPassword(String v) { this.oldPassword = v; }
        public String getNewPassword()       { return newPassword; }
        public void setNewPassword(String v) { this.newPassword = v; }
    }
}
