package com.zblog.api;

import com.zblog.domain.Comment;
import com.zblog.domain.Label;
import com.zblog.domain.Menu;
import com.zblog.domain.Post;
import com.zblog.domain.User;
import com.zblog.repo.CommentRepository;
import com.zblog.repo.LabelRepository;
import com.zblog.repo.MenuRepository;
import com.zblog.repo.PostRepository;
import com.zblog.repo.SettingRepository;
import com.zblog.repo.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 前台读文章的公开接口。
 *
 * 这个类的前身是 GithubCompatControllerTest —— 它逐条断言响应「长得像不像
 * GitHub」（Link 头、下划线字段名、search 的查询语法）。那层兼容没有了，
 * 现在断言的是接口自己的契约：分页信息在响应体里、字段驼峰、空间隔离。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PostControllerTest {

    @Autowired MockMvc mvc;
    @Autowired PostRepository posts;
    @Autowired LabelRepository labels;
    @Autowired MenuRepository menus;
    @Autowired UserRepository users;
    @Autowired CommentRepository comments;
    @Autowired SettingRepository settings;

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
        owner.setAvatarUrl("/uploads/2026/08/me.jpg");
        owner.setBio("hi");
        owner.setPasswordHash("x");
        owner.setOwner(true);
        users.save(owner);

        // 第二个有密码的账号 = 有自己空间的人，用来验证 ?u= 的隔离
        User other = new User();
        other.setLogin("yuanwenwen");
        other.setName("圆圆");
        other.setPasswordHash("x");
        users.save(other);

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

        newPost(200, "圆圆的第一篇", "你好", other, t0.plus(100, ChronoUnit.DAYS), article);

        Comment c = new Comment();
        c.setBody("沙发");
        c.setPost(photo);
        c.setAuthor(owner);
        c.setCreatedAt(t0);
        c.setUpdatedAt(t0);
        comments.save(c);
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
        p.setLabels(new LinkedHashSet<Label>(Arrays.asList(ls)));
        return posts.save(p);
    }

    // ── 列表与分页 ──────────────────────────────────────────

    @Test
    @DisplayName("列表：分页信息在响应体里，不在响应头")
    void listPaginates() throws Exception {
        mvc.perform(get("/api/posts").param("page", "1").param("perPage", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(10))
                .andExpect(jsonPath("$.total").value(14))
                .andExpect(jsonPath("$.page").value(1))
                .andExpect(jsonPath("$.perPage").value(10))
                .andExpect(jsonPath("$.hasNext").value(true));
    }

    @Test
    @DisplayName("列表：最后一页 hasNext 为假")
    void lastPageHasNoNext() throws Exception {
        mvc.perform(get("/api/posts").param("page", "2").param("perPage", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(4))
                .andExpect(jsonPath("$.hasNext").value(false));
    }

    @Test
    @DisplayName("文章列表在分页前排除栏目和旧标签中的动态")
    void excludesMomentsBeforePaging() throws Exception {
        Menu moments = new Menu();
        moments.setTitle("动态");
        moments.setTarget("think");
        menus.save(moments);
        User owner = users.findByLogin("zhuzhengwen").get();
        Instant recent = Instant.parse("2025-01-01T00:00:00Z");
        Post assigned = newPost(301, "动态栏目", "", owner, recent);
        assigned.setMenus(Collections.singleton(moments));
        posts.save(assigned);
        newPost(302, "旧思考标签", "", owner, recent.plusSeconds(1), newLabel("think", "64748b"));
        newPost(303, "普通文章", "", owner, recent.plusSeconds(2));

        mvc.perform(get("/api/posts").param("u", owner.getLogin())
                        .param("excludeMoments", "true").param("perPage", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(14))
                .andExpect(jsonPath("$.hasNext").value(true))
                .andExpect(jsonPath("$.items[0].number").value(303))
                .andExpect(jsonPath("$.items[1].number").value(99))
                .andExpect(jsonPath("$.items[2].number").value(12));

        mvc.perform(get("/api/posts").param("u", owner.getLogin())
                        .param("menu", moments.getId().toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.items[0].number").value(302))
                .andExpect(jsonPath("$.items[1].number").value(301));
    }

    @Test
    @DisplayName("列表：perPage 上限 100，防止一次拖垮库")
    void perPageIsCapped() throws Exception {
        mvc.perform(get("/api/posts").param("perPage", "99999"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.perPage").value(100));
    }

    @Test
    @DisplayName("列表：按标签过滤，多个标签是「同时含有」")
    void filtersByLabel() throws Exception {
        mvc.perform(get("/api/posts").param("label", "image"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].number").value(99));

        mvc.perform(get("/api/posts").param("label", "article,随笔"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(12));

        // 一篇文章不可能同时是 image 和 随笔
        mvc.perform(get("/api/posts").param("label", "image,随笔"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(0));
    }

    @Test
    @DisplayName("列表：u 指定谁的空间，看不到别人的文章")
    void filtersBySpace() throws Exception {
        mvc.perform(get("/api/posts").param("u", "yuanwenwen"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].number").value(200));

        mvc.perform(get("/api/posts").param("u", "zhuzhengwen"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(13));

        // 不传 u = 全站
        mvc.perform(get("/api/posts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(14));
    }

    // ── 字段形状 ────────────────────────────────────────────

    @Test
    @DisplayName("字段是驼峰的，作者带昵称，标签色不带 #")
    void fieldShape() throws Exception {
        mvc.perform(get("/api/posts/99"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.number").value(99))
                .andExpect(jsonPath("$.author.login").value("zhuzhengwen"))
                .andExpect(jsonPath("$.author.name").value("Z"))
                .andExpect(jsonPath("$.author.avatarUrl").value("/uploads/2026/08/me.jpg"))
                .andExpect(jsonPath("$.comments").value(1))
                .andExpect(jsonPath("$.labels[0].color").value("0969da"))
                // 伪装成 GitHub 时代的下划线字段不该再出现
                .andExpect(jsonPath("$.created_at").doesNotExist())
                .andExpect(jsonPath("$.html_url").doesNotExist())
                .andExpect(jsonPath("$.user").doesNotExist());
    }

    @Test
    @DisplayName("createdAt 是能被 new Date() 解析的 ISO 串")
    void createdAtIsIso() throws Exception {
        mvc.perform(get("/api/posts/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.createdAt").value("2024-03-06T08:30:00Z"));
    }

    @Test
    @DisplayName("标签里存的 # 会被清掉 —— 前端自己拼 #")
    void labelColorHasNoHash() throws Exception {
        mvc.perform(get("/api/labels"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.name == '随笔')].color").value("28a745"));
    }

    // ── 单篇与评论 ──────────────────────────────────────────

    @Test
    @DisplayName("单篇：命中与 404")
    void getPost() throws Exception {
        mvc.perform(get("/api/posts/7"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("文章 7"));

        mvc.perform(get("/api/posts/123456"))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("阅读量会累加")
    void viewsAccumulate() throws Exception {
        mvc.perform(get("/api/posts/3")).andExpect(jsonPath("$.views").value(1));
        mvc.perform(get("/api/posts/3")).andExpect(jsonPath("$.views").value(2));
    }

    @Test
    @DisplayName("评论列表；文章不存在时 404")
    void listComments() throws Exception {
        mvc.perform(get("/api/posts/99/comments"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].body").value("沙发"))
                .andExpect(jsonPath("$[0].author.login").value("zhuzhengwen"));

        mvc.perform(get("/api/posts/123456/comments"))
                .andExpect(status().isNotFound());
    }

    // ── 搜索 ────────────────────────────────────────────────

    @Test
    @DisplayName("搜索：q 命中标题")
    void searchMatchesTitle() throws Exception {
        mvc.perform(get("/api/posts").param("q", "文章 7"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].number").value(7));
    }

    @Test
    @DisplayName("搜索：q 命中正文")
    void searchMatchesBody() throws Exception {
        mvc.perform(get("/api/posts").param("q", "img/1.png"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].number").value(99));
    }

    @Test
    @DisplayName("搜索可以和标签、空间叠加")
    void searchCombinesWithFilters() throws Exception {
        mvc.perform(get("/api/posts").param("q", "你好").param("u", "zhuzhengwen"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(0));

        mvc.perform(get("/api/posts").param("q", "你好").param("u", "yuanwenwen"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1));
    }

    @Test
    @DisplayName("健康检查")
    void health() throws Exception {
        mvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ok").value(true));
    }
}
