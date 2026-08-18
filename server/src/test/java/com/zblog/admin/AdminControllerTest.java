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

import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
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

    private static final String PUBLIC = "/repos/zhuzhengwen/Z-BLOG";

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
        p.setTitle("来自 GitHub 的文章");
        p.setBody("正文");
        p.setAuthor(owner);
        p.setCreatedAt(Instant.parse("2024-03-05T08:30:00Z"));
        p.setUpdatedAt(Instant.parse("2024-03-05T08:30:00Z"));
        p.setLabels(new LinkedHashSet<>(Arrays.asList(article)));
        p.setSource("github");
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
        mvc.perform(get(PUBLIC + "/issues")).andExpect(status().isOk());
        mvc.perform(get(PUBLIC + "/labels")).andExpect(status().isOk());
        mvc.perform(get("/users/zhuzhengwen")).andExpect(status().isOk());
        mvc.perform(get("/health")).andExpect(status().isOk());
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
    @WithMockUser(roles = "ADMIN")
    @DisplayName("已登录但缺 CSRF token：写操作被拒")
    void csrfRequired() throws Exception {
        mvc.perform(post("/api/admin/posts")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("没带 token", "open")))
                .andExpect(status().isForbidden());
    }

    // ── 增删改 ────────────────────────────────────────────

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("新建文章：编号从 10000 起，避开 GitHub issue 号")
    void createUsesHighNumber() throws Exception {
        String res = mvc.perform(post("/api/admin/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("后台写的第一篇", "open", "article", "随笔")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("后台写的第一篇"))
                .andExpect(jsonPath("$.source").value("local"))
                .andExpect(jsonPath("$.labels.length()").value(2))
                .andReturn().getResponse().getContentAsString();

        int number = com.jayway.jsonpath.JsonPath.read(res, "$.number");
        assertThat(number).isGreaterThanOrEqualTo(10000);

        // 标签里的「随笔」是新名字，应当被自动创建
        assertThat(labels.findByName("随笔")).isPresent();
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("标题为空：400")
    void titleRequired() throws Exception {
        mvc.perform(post("/api/admin/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("   ", "open")))
                .andExpect(status().isBadRequest());
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("编辑 GitHub 来源的文章后，来源转为 local")
    void editingFlipsSourceToLocal() throws Exception {
        assertThat(posts.findByNumber(7).get().getSource()).isEqualTo("github");

        mvc.perform(put("/api/admin/posts/7").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("改过标题了", "open", "article")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.source").value("local"));

        // 这一步是防止重跑 --migrate 把后台的修改冲掉
        assertThat(posts.findByNumber(7).get().getSource()).isEqualTo("local");
        assertThat(posts.findByNumber(7).get().getTitle()).isEqualTo("改过标题了");
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("删除文章")
    void deletePost() throws Exception {
        mvc.perform(delete("/api/admin/posts/7").with(csrf()))
                .andExpect(status().isOk());

        assertThat(posts.findByNumber(7)).isNotPresent();
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("编辑不存在的文章：404")
    void editMissing() throws Exception {
        mvc.perform(put("/api/admin/posts/99999").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("不存在", "open")))
                .andExpect(status().isNotFound());
    }

    // ── 草稿可见性 ────────────────────────────────────────

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("草稿不出现在公开接口，但后台列表能看到")
    void draftsHiddenFromPublicApi() throws Exception {
        mvc.perform(post("/api/admin/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("这是一篇草稿", "closed")))
                .andExpect(status().isCreated());

        // 公开列表默认 state=open，草稿不该出现
        mvc.perform(get(PUBLIC + "/issues").param("per_page", "100"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.title=='这是一篇草稿')]").isEmpty());

        // 后台列表看得到，共 2 篇
        mvc.perform(get("/api/admin/posts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.items[?(@.title=='这是一篇草稿')].state").value("closed"));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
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
    @WithMockUser(roles = "ADMIN")
    @DisplayName("标签列表返回全部已有标签")
    void listLabels() throws Exception {
        mvc.perform(get("/api/admin/labels"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0]").value("article"));
    }
}
