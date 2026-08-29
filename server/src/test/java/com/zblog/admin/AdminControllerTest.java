package com.zblog.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zblog.domain.Label;
import com.zblog.domain.Post;
import com.zblog.domain.User;
import com.zblog.repo.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.anonymous;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 后台管理接口：权限边界、增删改、草稿可见性、来源标记 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AdminControllerTest {

    @Autowired MockMvc mvc;
    @Autowired PostRepository posts;
    @Autowired LabelRepository labels;
    @Autowired UserRepository users;
    @Autowired CommentRepository comments;
    @Autowired ObjectMapper json;
    @Autowired AdminService adminService;
    @Autowired PlatformTransactionManager txManager;

    private static final String PUBLIC = "/api";

    @BeforeEach
    void seed() {
        comments.deleteAll();
        posts.deleteAll();
        labels.deleteAll();
        users.deleteAll();

        User owner = new User();
        owner.setLogin("zhuzhengwen");
        owner.setName("Z");
        owner.setOwner(true);
        owner.setPasswordHash("$2a$10$notarealhash");
        users.save(owner);

        Label article = new Label();
        article.setName("article");
        article.setColor("d73a49");
        labels.save(article);

        Post p = new Post();
        p.setNumber(7);
        p.setTitle("一篇旧文章");
        p.setBody("正文");
        p.setAuthor(owner);
        p.setCreatedAt(Instant.parse("2024-03-05T08:30:00Z"));
        p.setUpdatedAt(Instant.parse("2024-03-05T08:30:00Z"));
        p.setLabels(new LinkedHashSet<>(Arrays.asList(article)));
        posts.save(p);
    }

    private String body(String title, String state, String... labelNames) throws Exception {
        Map<String, Object> m = new HashMap<>();
        m.put("title", title);
        m.put("body", "正文内容");
        m.put("state", state);
        m.put("pinned", false);
        m.put("labels", Arrays.asList(labelNames));
        return json.writeValueAsString(m);
    }

    // ── 权限边界 ──────────────────────────────────────────

    @Test
    @DisplayName("未登录：读写后台接口一律 401")
    void anonymousBlocked() throws Exception {
        mvc.perform(get("/api/admin/posts")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/admin/me")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/admin/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("偷偷发一篇", "open")))
                .andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/admin/posts/7").with(csrf()))
                .andExpect(status().isUnauthorized());

        assertThat(posts.count()).isEqualTo(1);
    }

    @Test
    @DisplayName("未登录：博客本身照常可读")
    void publicApiStaysOpen() throws Exception {
        mvc.perform(get(PUBLIC + "/posts")).andExpect(status().isOk());
        mvc.perform(get(PUBLIC + "/labels")).andExpect(status().isOk());
        mvc.perform(get("/api/site/profile")).andExpect(status().isOk());
        mvc.perform(get("/api/health")).andExpect(status().isOk());
    }

    @Test
    @DisplayName("/admin 与 /admin/ 都能进到后台页面，不是 404")
    void adminEntryForwards() throws Exception {
        // Spring Boot 只给 "/" 自动挂 index.html，子目录要靠 WebConfig 里的转发
        mvc.perform(get("/admin")).andExpect(status().isOk());
        mvc.perform(get("/admin/")).andExpect(status().isOk());
    }

    @Test
    @DisplayName("后台页面的 js/css 必须是绝对路径，否则 /admin 下整页空白")
    void adminAssetsUseAbsolutePaths() throws Exception {
        // 直接取静态文件本身：MockMvc 不会真的执行 forward:，
        // 请求 /admin 拿到的响应体是空的，校验不到内容
        String html = mvc.perform(get("/admin/index.html"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();

        // 访问 /admin（结尾无斜杠）时相对路径基准是 /，
        // 写成 src="admin.js" 会解析成 /admin.js → 404 → 脚本不执行 → 整页空白
        assertThat(html).contains("/admin/admin.js");
        assertThat(html).contains("/admin/admin.css");
        assertThat(html).doesNotContain("src=\"admin.js\"");
        assertThat(html).doesNotContain("href=\"admin.css\"");
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("已登录但缺 CSRF token：写操作被拒")
    void csrfRequired() throws Exception {
        mvc.perform(post("/api/admin/posts")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("没带 token", "open")))
                .andExpect(status().isForbidden());
    }

    // ── 增删改 ────────────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("新建文章：编号从 10000 起")
    void createUsesHighNumber() throws Exception {
        String res = mvc.perform(post("/api/admin/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("后台写的第一篇", "open", "article", "随笔")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("后台写的第一篇"))
                .andExpect(jsonPath("$.labels.length()").value(2))
                .andReturn().getResponse().getContentAsString();

        int number = com.jayway.jsonpath.JsonPath.read(res, "$.number");
        assertThat(number).isGreaterThanOrEqualTo(10000);

        // 标签里的「随笔」是新名字，应当被自动创建
        assertThat(labels.findByName("随笔")).isPresent();
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("标题为空：400")
    void titleRequired() throws Exception {
        mvc.perform(post("/api/admin/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("   ", "open")))
                .andExpect(status().isBadRequest());
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("删除文章")
    void deletePost() throws Exception {
        mvc.perform(delete("/api/admin/posts/7").with(csrf()))
                .andExpect(status().isOk());

        assertThat(posts.findByNumber(7)).isNotPresent();
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("编辑不存在的文章：404")
    void editMissing() throws Exception {
        mvc.perform(put("/api/admin/posts/99999").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("不存在", "open")))
                .andExpect(status().isNotFound());
    }

    // ── 草稿可见性 ────────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("草稿不出现在公开接口，但后台列表能看到")
    void draftsHiddenFromPublicApi() throws Exception {
        mvc.perform(post("/api/admin/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("这是一篇草稿", "closed")))
                .andExpect(status().isCreated());

        // 公开列表默认 state=open，草稿不该出现
        mvc.perform(get(PUBLIC + "/posts").param("perPage", "100"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.title=='这是一篇草稿')]").isEmpty());

        // 后台列表看得到，共 2 篇
        mvc.perform(get("/api/admin/posts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.items[?(@.title=='这是一篇草稿')].state").value("closed"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("公开接口不能靠 state 参数或直连编号翻出草稿")
    void draftsNotLeakedViaStateParamOrNumber() throws Exception {
        String created = mvc.perform(post("/api/admin/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("秘密草稿", "closed")))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        int number = json.readTree(created).get("number").asInt();

        // state=closed：以前会专门筛出草稿
        mvc.perform(get(PUBLIC + "/posts").with(anonymous())
                        .param("state", "closed").param("perPage", "100"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.title=='秘密草稿')]").isEmpty());

        // state=all：以前会整段跳过过滤，连草稿一起返回
        mvc.perform(get(PUBLIC + "/posts").with(anonymous())
                        .param("state", "all").param("perPage", "100"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.title=='秘密草稿')]").isEmpty());

        // 直连编号：匿名访客读草稿正文与评论，一律 404（不泄露编号存在）
        mvc.perform(get(PUBLIC + "/posts/" + number).with(anonymous()))
                .andExpect(status().isNotFound());
        mvc.perform(get(PUBLIC + "/posts/" + number + "/comments").with(anonymous()))
                .andExpect(status().isNotFound());
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("站长仍能按编号读到自己的草稿")
    void ownerCanReadOwnDraftByNumber() throws Exception {
        String created = mvc.perform(post("/api/admin/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("站长的草稿", "closed")))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        int number = json.readTree(created).get("number").asInt();

        mvc.perform(get(PUBLIC + "/posts/" + number))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("站长的草稿"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("后台列表支持搜索")
    void searchInAdminList() throws Exception {
        mvc.perform(post("/api/admin/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("只有这篇含关键词喵", "open")))
                .andExpect(status().isCreated());

        mvc.perform(get("/api/admin/posts").param("q", "关键词喵"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].title").value("只有这篇含关键词喵"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("标签列表返回全部已有标签")
    void listLabels() throws Exception {
        mvc.perform(get("/api/admin/labels"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0]").value("article"));
    }

    /**
     * 新建文章必须跑在【自己的】可写事务里，不能加入调用方的事务。
     *
     * AdminService 类头上是 @Transactional(readOnly = true)，所以新建那条路
     * 一旦以默认的 REQUIRED 传播去加入外层事务，就会连 readOnly 一起继承，
     * PostgreSQL 直接拒掉 INSERT（"不能在一个只读模式的事务中执行INSERT"）。
     *
     * 这里【不】靠数据库报错来验：测试跑在 H2 上，而 H2 的 setReadOnly 是
     * 空操作，只读事务照样能写，这个 bug 在 H2 上根本不出现。改成验行为 ——
     * 外层事务整个回滚，内层如果是独立事务，写进去的那一行应该活下来。
     */
    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("新建文章用的是独立可写事务，不继承调用方的只读事务")
    void createRunsInItsOwnWritableTransaction() {
        TransactionTemplate outer = new TransactionTemplate(txManager);
        outer.setReadOnly(true);
        outer.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);

        AdminPostRequest req = new AdminPostRequest();
        req.setTitle("独立事务里存下的");
        req.setBody("正文");
        req.setState("open");

        Integer number = outer.execute(status -> {
            AdminPostDto dto = adminService.create(req);
            status.setRollbackOnly();   // 外层整个回滚
            return dto.getNumber();
        });

        // 内层若只是「加入」外层，这一行会跟着外层的回滚一起消失
        assertThat(posts.findByNumber(number)).isPresent();
    }
}
