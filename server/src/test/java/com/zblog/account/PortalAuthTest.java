package com.zblog.account;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zblog.domain.User;
import com.zblog.repo.AppRepository;
import com.zblog.repo.LabelRepository;
import com.zblog.repo.PhotoRepository;
import com.zblog.repo.PostRepository;
import com.zblog.repo.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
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
    @Autowired PostRepository posts;
    @Autowired PhotoRepository photos;
    @Autowired LabelRepository labels;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired ObjectMapper json;

    @BeforeEach
    void seed() {
        // 内容先清：它们的作者/归属指向 users，不先删就删不掉用户。
        // 有的用例会以注册用户的身份写文章、传照片（后台按角色分层那一组）。
        posts.deleteAll();
        photos.deleteAll();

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
        // 这个名字得在库里真的存在且 active：AccountStatusFilter 每个请求都会
        // 复查一次账号状态，查无此人会被当成未登录（401），那样就测不到
        // 「登录了但权限不够」这条分支了
        activeReader("xiaoming");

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
    void appWebEntryIsPublic() throws Exception {
        mvc.perform(get("/app"))
                .andExpect(status().is3xxRedirection())
                .andExpect(redirectedUrl("/app/"));
        mvc.perform(get("/app/"))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl("/app/index.html"));
    }

    @Test
    void bearerRequestsDoNotReplaceBrowserSession() throws Exception {
        activeReader("xiaoming");
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/admin/login").with(csrf())
                        .param("username", "xiaoming").param("password", "readerpass"))
                .andExpect(status().isOk())
                .andReturn().getRequest().getSession(false);
        assertThat(session).isNotNull();

        String result = mvc.perform(post("/api/admin/app/login")
                        .session(session).contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("username", "zhuzhengwen", "password", "ownerpass"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String bearer = "Bearer " + json.readTree(result).get("token").asText();

        mvc.perform(get("/api/auth/me").session(session).header("Authorization", bearer))
                .andExpect(jsonPath("$.login").value("zhuzhengwen"));
        mvc.perform(get("/api/auth/me").session(session))
                .andExpect(jsonPath("$.login").value("xiaoming"));

        mvc.perform(post("/api/admin/app/logout").session(session).header("Authorization", bearer))
                .andExpect(status().isOk());
        mvc.perform(get("/api/auth/me").session(session))
                .andExpect(jsonPath("$.login").value("xiaoming"));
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

    // ── 站长手动新建 / 按条件查找 ────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = {"ADMIN", "USER"})
    @DisplayName("站长手动新建的账号默认 active，建了就能直接登录，不用再自审")
    void adminCreateUserIsActive() throws Exception {
        mvc.perform(post("/api/admin/users").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("login", "manual1", "password", "secret123", "name", "手建"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("active"))
                .andExpect(jsonPath("$.login").value("manual1"));

        User u = users.findByLogin("manual1").orElseThrow(IllegalStateException::new);
        assertThat(u.getStatus()).isEqualTo(Roles.ACTIVE);
        assertThat(u.getPasswordHash()).isNotEqualTo("secret123");   // 必须是哈希

        // 直接登录（无需审核）
        mvc.perform(post("/api/admin/login").with(csrf())
                        .param("username", "manual1").param("password", "secret123"))
                .andExpect(status().isOk());
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = {"ADMIN", "USER"})
    @DisplayName("手动新建可指定待审，且撞车/弱密码复用注册那套校验")
    void adminCreateValidation() throws Exception {
        // 指定 pending
        mvc.perform(post("/api/admin/users").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("login", "manual2", "password", "secret123", "status", "pending"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("pending"));

        // 用户名撞车 → 409
        mvc.perform(post("/api/admin/users").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("login", "manual2", "password", "another1"))))
                .andExpect(status().isConflict());

        // 弱密码 → 400
        mvc.perform(post("/api/admin/users").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("login", "manual3", "password", "123"))))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("新建用户是站长专属：注册用户 POST /api/admin/users 一律 403")
    @WithMockUser(username = "reader", roles = "USER")
    void createUserIsOwnerOnly() throws Exception {
        // 同 readerCannotReachAdmin：先让这个账号在库里真实存在，
        // 否则 AccountStatusFilter 会把它当成未登录，测到的就是 401 而不是 403
        activeReader("reader");

        mvc.perform(post("/api/admin/users").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("login", "sneaky", "password", "secret123"))))
                .andExpect(status().isForbidden());
        assertThat(users.findByLogin("sneaky")).isNotPresent();
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = {"ADMIN", "USER"})
    @DisplayName("按关键词和状态查找用户")
    void searchUsers() throws Exception {
        create("alice", "secret123", "active");
        create("alicia", "secret123", "pending");
        create("bob", "secret123", "active");

        // 关键词 alic → 命中 alice + alicia
        mvc.perform(get("/api/admin/users").param("q", "alic"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2));

        // 关键词 + 状态：alic 且 active → 只剩 alice
        mvc.perform(get("/api/admin/users").param("q", "alic").param("status", "active"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].login").value("alice"));

        // 只按状态：pending → alicia
        mvc.perform(get("/api/admin/users").param("status", "pending"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.login=='alicia')]").exists())
                .andExpect(jsonPath("$.items[?(@.login=='alice')]").doesNotExist());
    }

    // ── 工具 ────────────────────────────────────────────────

    private void create(String login, String password, String status) throws Exception {
        mvc.perform(post("/api/admin/users").with(csrf())
                        .with(org.springframework.security.test.web.servlet.request
                                .SecurityMockMvcRequestPostProcessors.user("zhuzhengwen").roles("ADMIN", "USER"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("login", login, "password", password, "status", status))))
                .andExpect(status().isCreated());
    }


    // ── 注册用户管自己的内容（后台按角色分层）──────────────

    @Test
    @WithMockUser(username = "xiaoming", roles = "USER")
    @DisplayName("注册用户能管自己的内容：/api/me 那套是通的")
    void readerManagesOwnContent() throws Exception {
        activeReader("xiaoming");

        mvc.perform(post("/api/me/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "我的第一篇", "body", "你好", "state", "open"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("我的第一篇"));

        mvc.perform(get("/api/me/posts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].title").value("我的第一篇"));

        mvc.perform(get("/api/me/photos"))
                .andExpect(status().isOk());
    }

    @Test
    @WithMockUser(username = "xiaoming", roles = "USER")
    @DisplayName("注册用户能存丰富资料：学校/公司/职位/爱好/照片往返")
    void readerRichProfileRoundTrip() throws Exception {
        activeReader("xiaoming");

        mvc.perform(put("/api/me/profile").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map(
                                "name", "小明",
                                "bio", "你好",
                                "school", "杭州大学",
                                "company", "字节",
                                "jobTitle", "工程师",
                                "hobbies", "摄影, 篮球",
                                "photos", java.util.Arrays.asList("/uploads/a.jpg", "  ", "/uploads/b.jpg")))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.school").value("杭州大学"))
                .andExpect(jsonPath("$.hobbies").value("摄影, 篮球"))
                // 空白项被丢弃：两张而不是三张
                .andExpect(jsonPath("$.photos.length()").value(2));

        mvc.perform(get("/api/me/profile"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.company").value("字节"))
                .andExpect(jsonPath("$.jobTitle").value("工程师"))
                .andExpect(jsonPath("$.photos[0]").value("/uploads/a.jpg"))
                .andExpect(jsonPath("$.photos[1]").value("/uploads/b.jpg"));

        // 博客「关于我」读的就是这条公开接口：注册用户 owner=false，且带上丰富字段
        mvc.perform(get("/api/site/profile").param("u", "xiaoming"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.owner").value(false))
                .andExpect(jsonPath("$.school").value("杭州大学"))
                .andExpect(jsonPath("$.photos.length()").value(2));
    }

    @Test
    @WithMockUser(username = "xiaoming", roles = "USER")
    @DisplayName("注册用户能上传：编辑器插图和相册各一个口")
    void readerCanUpload() throws Exception {
        activeReader("xiaoming");

        MockMultipartFile png = new MockMultipartFile(
                "file", "a.png", "image/png", new byte[]{(byte) 0x89, 'P', 'N', 'G'});

        mvc.perform(multipart("/api/me/upload").file(png).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").exists())
                .andExpect(jsonPath("$.markdown").exists());

        mvc.perform(multipart("/api/me/photos/upload").file(png).with(csrf())
                        .param("title", "一张照片"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("一张照片"));
    }

    @Test
    @DisplayName("没登录连自己的内容也够不着：/api/me 是 401")
    void anonymousCannotReachMyContent() throws Exception {
        mvc.perform(get("/api/me/posts")).andExpect(status().isUnauthorized());
        mvc.perform(multipart("/api/me/upload")
                        .file(new MockMultipartFile("file", "a.png", "image/png", new byte[]{1}))
                        .with(csrf()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(username = "xiaoming", roles = "USER")
    @DisplayName("注册用户能改自己的头像、昵称和简介")
    void readerEditsOwnProfile() throws Exception {
        activeReader("xiaoming");

        mvc.perform(put("/api/auth/me").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("name", "小明", "bio", "随便写写",
                                "avatarUrl", "/uploads/2026/08/x.jpg"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("小明"))
                .andExpect(jsonPath("$.avatarUrl").value("/uploads/2026/08/x.jpg"));

        // 改完立刻在自己的空间上生效 —— 门户左栏读的就是这一行
        mvc.perform(get("/api/site/profile").param("u", "xiaoming"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("小明"))
                .andExpect(jsonPath("$.bio").value("随便写写"));
    }

    @Test
    @WithMockUser(username = "xiaoming", roles = "USER")
    @DisplayName("改密码要拿得出原密码，新密码太短要挡下来")
    void readerChangesOwnPassword() throws Exception {
        activeReader("xiaoming");

        mvc.perform(post("/api/auth/me/password").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("oldPassword", "猜错了", "newPassword", "brandnew1"))))
                .andExpect(status().isBadRequest());

        mvc.perform(post("/api/auth/me/password").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("oldPassword", "readerpass", "newPassword", "123"))))
                .andExpect(status().isBadRequest());

        mvc.perform(post("/api/auth/me/password").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("oldPassword", "readerpass", "newPassword", "brandnew1"))))
                .andExpect(status().isOk());

        assertThat(passwordEncoder.matches("brandnew1",
                users.findByLogin("xiaoming").get().getPasswordHash())).isTrue();
    }

    // ── 停用要立刻生效 ──────────────────────────────────────
    //
    // 这一组钉的是 AccountStatusFilter。在它之前，Spring Security 只在登录
    // 那一刻查账号状态，站长点了「停用」之后对方开着的标签页照样能发文章，
    // 手机 App 的令牌更是能再用满 90 天。

    @Test
    @WithMockUser(username = "xiaoming", roles = "USER")
    @DisplayName("停用一个账号，他手上已经建立的会话立刻失效")
    void disablingAccountKillsLiveSession() throws Exception {
        activeReader("xiaoming");

        // 停用之前：一切正常
        mvc.perform(get("/api/me/posts")).andExpect(status().isOk());

        // 站长在后台点了「停用」（端点写的是 reject，两个按钮同一条路）
        User reader = users.findByLogin("xiaoming").get();
        reader.setStatus(Roles.REJECTED);
        users.save(reader);

        // 不必等他重新登录：下一个请求就被当成未登录
        mvc.perform(get("/api/me/posts")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/me/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "停用后还想发", "body", "x", "state", "open"))))
                .andExpect(status().isUnauthorized());

        assertThat(posts.findAll()).noneMatch(p -> "停用后还想发".equals(p.getTitle()));
    }

    @Test
    @WithMockUser(username = "xiaoming", roles = "USER")
    @DisplayName("待审核的账号同样进不来，哪怕手上有会话")
    void pendingAccountCannotAct() throws Exception {
        activeReader("xiaoming");

        User reader = users.findByLogin("xiaoming").get();
        reader.setStatus(Roles.PENDING);
        users.save(reader);

        mvc.perform(get("/api/me/posts")).andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = {"ADMIN", "USER"})
    @DisplayName("站长不受状态闸影响：他是这个站唯一进得去的人，不能被锁在外面")
    void ownerNeverLockedOut() throws Exception {
        mvc.perform(get("/api/admin/posts")).andExpect(status().isOk());
    }

    // ── 站点级字段只有站长说了算 ────────────────────────────

    @Test
    @WithMockUser(username = "xiaoming", roles = "USER")
    @DisplayName("注册用户置顶不了自己的文章：前台列表是全站按 pinned 排的")
    void readerCannotPinOwnPost() throws Exception {
        activeReader("xiaoming");

        mvc.perform(post("/api/me/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "想顶到首页", "body", "x",
                                "state", "open", "pinned", true))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.pinned").value(false));

        assertThat(posts.findAll()).allMatch(p -> !Boolean.TRUE.equals(p.getPinned()));
    }

    @Test
    @WithMockUser(username = "xiaoming", roles = "USER")
    @DisplayName("注册用户也能新建标签：标签是全站共用词表，「填了就建」对所有人开放")
    void readerCanCreateLabels() throws Exception {
        activeReader("xiaoming");
        long before = labels.count();

        mvc.perform(post("/api/me/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "带个新标签", "body", "x", "state", "open",
                                "labels", java.util.Arrays.asList("我建的标签")))))
                .andExpect(status().isCreated())
                // 新名字直接建出来并挂到文章上
                .andExpect(jsonPath("$.labels.length()").value(1))
                .andExpect(jsonPath("$.labels[0]").value("我建的标签"));

        assertThat(labels.findByName("我建的标签")).isPresent();
        assertThat(labels.count()).isEqualTo(before + 1);
    }

    @Test
    @WithMockUser(username = "xiaoming", roles = "USER")
    @DisplayName("/api/me/labels 只返回自己用过的标签")
    void readerSeesOnlyOwnUsedLabels() throws Exception {
        activeReader("xiaoming");

        mvc.perform(post("/api/me/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "甲", "body", "x", "state", "open",
                                "labels", java.util.Arrays.asList("我的标签")))))
                .andExpect(status().isCreated());

        mvc.perform(get("/api/me/labels"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0]").value("我的标签"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = {"ADMIN", "USER"})
    @DisplayName("站长仍然能置顶、能顺手建新标签 —— 收紧的只是注册用户那条路")
    void ownerKeepsSiteLevelFields() throws Exception {
        mvc.perform(post("/api/admin/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "站长的置顶", "body", "x", "state", "open",
                                "pinned", true,
                                "labels", java.util.Arrays.asList("站长新建的标签")))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.pinned").value(true))
                .andExpect(jsonPath("$.labels[0]").value("站长新建的标签"));

        assertThat(labels.findByName("站长新建的标签")).isPresent();
    }

    // ── 上传白名单 ──────────────────────────────────────────

    @Test
    @WithMockUser(username = "xiaoming", roles = "USER")
    @DisplayName("SVG 传不上去：它是 XML，能内嵌脚本，而 /uploads 是同源的")
    void svgUploadRejected() throws Exception {
        activeReader("xiaoming");

        MockMultipartFile svg = new MockMultipartFile("file", "x.svg", "image/svg+xml",
                "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>"
                        .getBytes(java.nio.charset.StandardCharsets.UTF_8));

        mvc.perform(multipart("/api/me/upload").file(svg).with(csrf()))
                .andExpect(status().isBadRequest());
        mvc.perform(multipart("/api/me/photos/upload").file(svg).with(csrf()))
                .andExpect(status().isBadRequest());
    }

    @Test
    @WithMockUser(username = "xiaoming", roles = "USER")
    @DisplayName("改自己的资料改不到站长头上：/api/admin/profile 仍然 403")
    void readerCannotEditOwnerProfile() throws Exception {
        activeReader("xiaoming");

        mvc.perform(put("/api/admin/profile").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("name", "我是站长"))))
                .andExpect(status().isForbidden());
    }

    /** 让 @WithMockUser 那个名字在库里真的存在且可用 —— Service 会按登录名找人 */
    private void activeReader(String login) {
        if (users.findByLogin(login).isPresent()) return;
        User u = new User();
        u.setLogin(login);
        u.setName(login);
        u.setOwner(false);
        u.setRole(Roles.READER);
        u.setStatus(Roles.ACTIVE);
        u.setPasswordHash(passwordEncoder.encode("readerpass"));
        users.save(u);
    }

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
