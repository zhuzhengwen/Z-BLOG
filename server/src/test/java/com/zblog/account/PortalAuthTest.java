package com.zblog.account;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zblog.domain.User;
import com.zblog.repo.AppRepository;
import com.zblog.repo.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * 门户开放注册之后的权限边界。
 *
 * 这个文件存在的理由只有一条：在「只有站长能登录」的年代，
 * /api/admin/** 写成 authenticated() 是安全的；开放注册那一刻起它就不安全了。
 * 下面每个用例都是在钉死那条线。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PortalAuthTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired AppRepository apps;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired ObjectMapper json;

    @BeforeEach
    void seed() {
        // 上一个用例注册出来的账号清掉，用例之间互不影响
        users.findAll().stream()
                .filter(u -> !Boolean.TRUE.equals(u.getOwner()))
                .forEach(users::delete);

        if (!users.findFirstByOwnerTrue().isPresent()) {
            User owner = new User();
            owner.setLogin("zhuzhengwen");
            owner.setOwner(true);
            owner.setRole(Roles.OWNER);
            owner.setStatus(Roles.ACTIVE);
            owner.setPasswordHash(passwordEncoder.encode("ownerpass"));
            users.save(owner);
        }
    }

    // ── 注册与审核 ──────────────────────────────────────────

    @Test
    @DisplayName("注册落库即待审，此时登录会被明确告知在等审核，而不是含糊的密码错误")
    void registerLandsPending() throws Exception {
        register("xiaoming", "secret123");

        User created = users.findByLogin("xiaoming").orElseThrow(IllegalStateException::new);
        assertThat(created.getStatus()).isEqualTo(Roles.PENDING);
        assertThat(created.getRole()).isEqualTo(Roles.READER);
        // 密码必须是哈希过的
        assertThat(created.getPasswordHash()).isNotEqualTo("secret123");

        mvc.perform(post("/api/admin/login").with(csrf())
                        .param("username", "xiaoming")
                        .param("password", "secret123"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("审核")));
    }

    @Test
    @DisplayName("站长批准之后才能登录")
    void approvalUnlocksLogin() throws Exception {
        register("xiaohong", "secret123");
        Long id = users.findByLogin("xiaohong").orElseThrow(IllegalStateException::new).getId();

        mvc.perform(post("/api/admin/users/" + id + "/approve").with(csrf())
                        .with(org.springframework.security.test.web.servlet.request
                                .SecurityMockMvcRequestPostProcessors.user("zhuzhengwen").roles("ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value(Roles.ACTIVE));

        mvc.perform(post("/api/admin/login").with(csrf())
                        .param("username", "xiaohong")
                        .param("password", "secret123"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.login").value("xiaohong"))
                // 注册用户不是站长，这个标记前端拿来决定要不要显示后台入口
                .andExpect(jsonPath("$.owner").value(false));
    }

    @Test
    @DisplayName("用户名撞车返回 409，密码太短返回 400")
    void registerValidation() throws Exception {
        register("xiaoming", "secret123");

        mvc.perform(post("/api/auth/register").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("login", "xiaoming", "password", "another123"))))
                .andExpect(status().isConflict());

        mvc.perform(post("/api/auth/register").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("login", "duanmi", "password", "123"))))
                .andExpect(status().isBadRequest());

        // admin 这类名字不许抢注，否则后台入口会被人用同名账号搅浑
        mvc.perform(post("/api/auth/register").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("login", "admin", "password", "secret123"))))
                .andExpect(status().isConflict());
    }

    // ── 权限边界 ────────────────────────────────────────────

    @Test
    @WithMockUser(username = "xiaoming", roles = "USER")
    @DisplayName("注册用户碰不到后台：站点配置一律 403，不是 401")
    void readerCannotReachAdmin() throws Exception {
        // 403 而不是 401 很重要：401 会让前端以为 session 过期，
        // 把人踢回登录页反复循环，用户根本看不懂发生了什么
        mvc.perform(get("/api/admin/apps")).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/users")).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/posts")).andExpect(status().isForbidden());
        mvc.perform(post("/api/admin/menus").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "偷加的", "kind", "label", "target", "x"))))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("未登录：/api/auth/me 返回 200 而不是 401，门户才好判断显示登录还是头像")
    void anonymousMeIsNotAnError() throws Exception {
        mvc.perform(get("/api/auth/me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.login").doesNotExist());
    }

    @Test
    @DisplayName("未登录看不到需要登录才可见的应用图标")
    void visibilityIsEnforcedServerSide() throws Exception {
        com.zblog.domain.App secret = new com.zblog.domain.App();
        secret.setAppKey("vault");
        secret.setTitle("只有站长看得到");
        secret.setModule("link");
        secret.setVisibility("owner");
        secret.setCreatedAt(java.time.Instant.now());
        secret.setUpdatedAt(java.time.Instant.now());
        apps.save(secret);

        try {
            // 藏起来的应用压根不该出现在响应体里 —— 交给前端隐藏等于没隐藏
            mvc.perform(get("/api/site/apps"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[?(@.appKey=='vault')]").doesNotExist())
                    .andExpect(jsonPath("$[?(@.appKey=='blog')]").exists());

            mvc.perform(get("/api/site/apps/vault")).andExpect(status().isNotFound());
        } finally {
            apps.delete(secret);
        }
    }

    @Test
    @DisplayName("「我的」不再是应用：应用列表里只剩真正要管的功能")
    void meIsNotAnApp() throws Exception {
        // V9 把它删了，配置搬进了 settings。它要是还在，门户网格和后台
        // 应用列表里就会多出一个点进去无事可做的登录入口。
        assertThat(apps.findByAppKey("me")).isNotPresent();

        mvc.perform(get("/api/site/apps"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.module=='me')]").doesNotExist())
                .andExpect(jsonPath("$[?(@.appKey=='blog')]").exists())
                .andExpect(jsonPath("$[?(@.appKey=='photos')]").exists());
    }

    @Test
    @DisplayName("关掉注册之后，后端直接拒收 —— 不能只靠前端藏入口")
    void closedRegistrationIsEnforcedServerSide() throws Exception {
        mvc.perform(put("/api/admin/portal-auth").with(csrf())
                        .with(org.springframework.security.test.web.servlet.request
                                .SecurityMockMvcRequestPostProcessors.user("zhuzhengwen").roles("ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("allowRegister", Boolean.FALSE))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allowRegister").value(false));

        try {
            mvc.perform(post("/api/auth/register").with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body(map("login", "sneaky", "password", "secret123"))))
                    .andExpect(status().isForbidden());

            assertThat(users.findByLogin("sneaky")).isNotPresent();

            // 前台配置里也要如实反映，否则登录框还会显示注册入口
            mvc.perform(get("/api/site/config"))
                    .andExpect(jsonPath("$.auth.allowRegister").value(false));
        } finally {
            // 别把关掉的状态留给后面的用例
            mvc.perform(put("/api/admin/portal-auth").with(csrf())
                    .with(org.springframework.security.test.web.servlet.request
                            .SecurityMockMvcRequestPostProcessors.user("zhuzhengwen").roles("ADMIN"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body(map("allowRegister", Boolean.TRUE))));
        }
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = {"ADMIN", "USER"})
    @DisplayName("每个应用的配置各改各的，改 config 不会碰掉图标和排序")
    void configIsPerApp() throws Exception {
        Long blogId = apps.findByAppKey("blog").orElseThrow(IllegalStateException::new).getId();
        String beforeIcon = apps.findByAppKey("blog").get().getIcon();

        mvc.perform(put("/api/admin/apps/" + blogId + "/config").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("config", "{\"perPage\":25}"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.config").value("{\"perPage\":25}"))
                .andExpect(jsonPath("$.icon").value(beforeIcon));

        // 相册那个应用的配置不受影响
        assertThat(apps.findByAppKey("photos").get().getConfig()).contains("columns");
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = {"ADMIN", "USER"})
    @DisplayName("config 必须是 JSON 对象，塞个数组或半截字符串要挡下来")
    void configMustBeJsonObject() throws Exception {
        Long blogId = apps.findByAppKey("blog").orElseThrow(IllegalStateException::new).getId();

        mvc.perform(put("/api/admin/apps/" + blogId + "/config").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("config", "[1,2,3]"))))
                .andExpect(status().isBadRequest());

        mvc.perform(put("/api/admin/apps/" + blogId + "/config").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("config", "{oops"))))
                .andExpect(status().isBadRequest());
    }

    // ── 工具 ────────────────────────────────────────────────

    private void register(String login, String password) throws Exception {
        mvc.perform(post("/api/auth/register").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("login", login, "password", password))))
                .andExpect(status().isCreated());
    }

    private String body(Map<String, Object> fields) throws Exception {
        return json.writeValueAsString(fields);
    }

    private Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new HashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }
}
