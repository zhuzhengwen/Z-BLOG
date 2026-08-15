package com.zblog.api;

import com.zblog.domain.*;
import com.zblog.repo.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * 验证后端吐出的形状能被现有前端原样吃下。
 * 断言依据全部来自前端真实调用点（js/api.js、js/render.js、js/app.js），不是臆想的。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GithubCompatControllerTest {

    @Autowired MockMvc mvc;
    @Autowired PostRepository posts;
    @Autowired LabelRepository labels;
    @Autowired UserRepository users;
    @Autowired CommentRepository comments;
    @Autowired SettingRepository settings;

    private static final String BASE = "/repos/zhuzhengwen/Z-BLOG";

    @BeforeEach
    void seed() {
        comments.deleteAll();
        posts.deleteAll();
        labels.deleteAll();
        users.deleteAll();
        settings.deleteAll();

        User owner = new User();
        owner.setLogin("zhuzhengwen");
        owner.setName("Z");
        owner.setAvatarUrl("https://avatars.githubusercontent.com/u/1?v=4");
        owner.setHtmlUrl("https://github.com/zhuzhengwen");
        owner.setBio("hi");
        owner.setFollowers(7);
        owner.setPublicRepos(20);
        owner.setOwner(true);
        users.save(owner);

        Label article = newLabel("article", "d73a49");
        // 故意存一个带 # 的，验证 mapper 会清理掉
        Label tag = newLabel("随笔", "#28a745");
        Label image = newLabel("image", "0969da");

        Instant t0 = Instant.parse("2024-03-05T08:30:00Z");
        for (int i = 1; i <= 12; i++) {
            newPost(i, "文章 " + i, "正文 " + i, owner, t0.plus(i, ChronoUnit.DAYS), article, tag);
        }
        Post photo = newPost(99, "照片墙", "![x](https://img/1.png)", owner,
                t0.plus(99, ChronoUnit.DAYS), image);

        Comment c = new Comment();
        c.setBody("沙发");
        c.setPost(photo);
        c.setAuthor(owner);
        c.setCreatedAt(t0);
        c.setUpdatedAt(t0);
        comments.save(c);

        putSetting("stargazers_count", "42");
        putSetting("forks_count", "5");
    }

    private Label newLabel(String name, String color) {
        Label l = new Label();
        l.setName(name);
        l.setColor(color);
        return labels.save(l);
    }

    private Post newPost(int number, String title, String body, User author, Instant at, Label... ls) {
        Post p = new Post();
        p.setNumber(number);
        p.setTitle(title);
        p.setBody(body);
        p.setAuthor(author);
        p.setCreatedAt(at);
        p.setUpdatedAt(at);
        p.setCommentsCount(number == 99 ? 1 : 0);
        p.setLabels(new LinkedHashSet<>(java.util.Arrays.asList(ls)));
        return posts.save(p);
    }

    private void putSetting(String key, String value) {
        Setting s = new Setting();
        s.setKey(key);
        s.setValue(value);
        settings.save(s);
    }

    // ── getIssues（api.js:79）─────────────────────────────────

    @Test
    @DisplayName("列表：分页、Link 头、CORS 暴露 Link")
    void listIssues() throws Exception {
        String link = mvc.perform(get(BASE + "/issues")
                        .param("state", "open").param("page", "1").param("per_page", "10")
                        .param("sort", "created").param("direction", "desc")
                        .header(HttpHeaders.ORIGIN, "http://localhost:5500"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(10))
                // 前端 api.js:83 会用 !i.pull_request 过滤，多这个字段整篇文章就没了
                .andExpect(jsonPath("$[0].pull_request").doesNotExist())
                // render.js:287 当计数渲染，必须是数字
                .andExpect(jsonPath("$[0].comments").isNumber())
                .andExpect(jsonPath("$[0].user.login").value("zhuzhengwen"))
                // 默认按创建时间倒序，最新的是 #99
                .andExpect(jsonPath("$[0].number").value(99))
                .andExpect(header().string("Access-Control-Expose-Headers",
                        org.hamcrest.Matchers.containsString("Link")))
                .andReturn().getResponse().getHeader("Link");

        // api.js:70 只认 rel="next"
        assertThat(link).contains("rel=\"next\"");
        assertThat(link).contains("page=2");
    }

    @Test
    @DisplayName("列表：最后一页没有 next")
    void lastPageHasNoNext() throws Exception {
        String link = mvc.perform(get(BASE + "/issues")
                        .param("page", "2").param("per_page", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andReturn().getResponse().getHeader("Link");

        assertThat(link == null || !link.contains("rel=\"next\"")).isTrue();
    }

    @Test
    @DisplayName("列表：Link 里保留原有查询参数")
    void linkKeepsOtherParams() throws Exception {
        String link = mvc.perform(get(BASE + "/issues")
                        .param("state", "open").param("labels", "article").param("per_page", "5"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getHeader("Link");

        assertThat(link).contains("labels=article");
        assertThat(link).contains("state=open");
    }

    @Test
    @DisplayName("列表：按标签过滤")
    void filterByLabel() throws Exception {
        mvc.perform(get(BASE + "/issues").param("labels", "image").param("per_page", "100"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].number").value(99));
    }

    @Test
    @DisplayName("列表：多个标签是「同时含有」")
    void filterByMultipleLabelsIsAnd() throws Exception {
        mvc.perform(get(BASE + "/issues").param("labels", "article,image").param("per_page", "100"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    // ── 前端渲染契约 ──────────────────────────────────────────

    @Test
    @DisplayName("标签 color 不带 #（render.js:306 会自己拼）")
    void labelColorHasNoHash() throws Exception {
        mvc.perform(get(BASE + "/issues/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.labels[?(@.name=='随笔')].color").value("28a745"))
                .andExpect(jsonPath("$.labels[?(@.name=='article')].color").value("d73a49"));
    }

    @Test
    @DisplayName("头像自带查询串，拼 &s=40 后仍是合法 URL（render.js:401）")
    void avatarUrlIsConcatSafe() throws Exception {
        String avatar = com.jayway.jsonpath.JsonPath.read(
                mvc.perform(get(BASE + "/issues/1")).andReturn().getResponse().getContentAsString(),
                "$.user.avatar_url");

        assertThat(avatar).contains("?");
        java.net.URI concat = java.net.URI.create(avatar + "&s=40");
        assertThat(concat.getQuery()).contains("s=40");
    }

    @Test
    @DisplayName("html_url 为空时兜底指向站内")
    void htmlUrlFallsBackToSite() throws Exception {
        mvc.perform(get(BASE + "/issues/1"))
                .andExpect(jsonPath("$.html_url").value("https://myblog.com/#/post/1"));
    }

    @Test
    @DisplayName("created_at 是可被 new Date() 解析的 ISO 格式")
    void createdAtIsIso() throws Exception {
        String created = com.jayway.jsonpath.JsonPath.read(
                mvc.perform(get(BASE + "/issues/1")).andReturn().getResponse().getContentAsString(),
                "$.created_at");

        assertThat(Instant.parse(created)).isNotNull();
    }

    // ── 单篇 / 评论 / 标签 / 仓库 / 用户 ───────────────────────

    @Test
    @DisplayName("单篇：命中与 404")
    void getIssue() throws Exception {
        mvc.perform(get(BASE + "/issues/12"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.number").value(12));

        mvc.perform(get(BASE + "/issues/12345")).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("阅读量会累加")
    void viewsIncrement() throws Exception {
        mvc.perform(get(BASE + "/issues/12")).andExpect(status().isOk());
        mvc.perform(get(BASE + "/issues/12")).andExpect(status().isOk());

        // 无参的 orElseThrow() 是 Java 10+，这里要兼容 Java 8
        assertThat(posts.findByNumber(12)
                .orElseThrow(() -> new AssertionError("文章 #12 应当存在"))
                .getViews()).isEqualTo(2);
    }

    @Test
    @DisplayName("评论列表")
    void listComments() throws Exception {
        mvc.perform(get(BASE + "/issues/99/comments"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].body").value("沙发"))
                .andExpect(jsonPath("$[0].user.login").value("zhuzhengwen"));
    }

    @Test
    @DisplayName("标签列表 color 同样不带 #")
    void listLabels() throws Exception {
        mvc.perform(get(BASE + "/labels").param("per_page", "100"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[?(@.name=='随笔')].color").value("28a745"));
    }

    @Test
    @DisplayName("仓库信息给出 star / fork 数（app.js:444）")
    void getRepo() throws Exception {
        mvc.perform(get(BASE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stargazers_count").value(42))
                .andExpect(jsonPath("$.forks_count").value(5));
    }

    @Test
    @DisplayName("用户信息用下划线命名（app.js:441）")
    void getUser() throws Exception {
        mvc.perform(get("/users/zhuzhengwen"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.public_repos").value(20))
                .andExpect(jsonPath("$.followers").value(7));
    }

    @Test
    @DisplayName("用户名对不上时兜底取站长")
    void getUserFallsBackToOwner() throws Exception {
        mvc.perform(get("/users/someone-else"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.login").value("zhuzhengwen"));
    }

    // ── 搜索（api.js:117 / api.js:127）────────────────────────

    @Test
    @DisplayName("搜索：解析 label:\"x\" 限定符，用于文章计数")
    void searchParsesLabelQualifier() throws Exception {
        mvc.perform(get("/search/issues")
                        .param("q", "repo:zhuzhengwen/Z-BLOG is:issue is:open label:\"article\"")
                        .param("per_page", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total_count").value(12));
    }

    @Test
    @DisplayName("搜索：自由文本命中标题")
    void searchFreeText() throws Exception {
        mvc.perform(get("/search/issues")
                        .param("q", "文章 7 repo:zhuzhengwen/Z-BLOG is:issue is:open")
                        .param("page", "1").param("per_page", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].number").value(7));
    }

    @Test
    @DisplayName("搜索：命中正文")
    void searchMatchesBody() throws Exception {
        mvc.perform(get("/search/issues")
                        .param("q", "img/1.png repo:zhuzhengwen/Z-BLOG is:issue"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].number").value(99));
    }

    @Test
    @DisplayName("健康检查")
    void health() throws Exception {
        mvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ok").value(true));
    }
}
