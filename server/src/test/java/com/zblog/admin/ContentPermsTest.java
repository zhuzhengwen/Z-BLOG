package com.zblog.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zblog.domain.Label;
import com.zblog.domain.Photo;
import com.zblog.domain.Post;
import com.zblog.domain.User;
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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * 内容管理按角色分权：标签归属（用户只管自己建的、站长管全部）+ 相册里文章配图标注。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ContentPermsTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired LabelRepository labels;
    @Autowired PostRepository posts;
    @Autowired PhotoRepository photos;
    @Autowired PasswordEncoder encoder;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void seed() {
        // 共享 H2：关掉引用完整性后清内容表（不动 pages/menus 等迁移预置行）。
        // labels 会连带清，本类的断言都只针对自己新建的标签，不依赖全站计数。
        jdbc.execute("SET REFERENTIAL_INTEGRITY FALSE");
        for (String t : new String[]{"music_tracks", "post_likes", "comments", "post_labels",
                                      "posts", "labels", "photos", "friendships", "messages", "users"}) {
            jdbc.execute("delete from " + t);
        }
        jdbc.execute("SET REFERENTIAL_INTEGRITY TRUE");

        users.save(user("zhuzhengwen", true));
        users.save(user("alice", false));
        users.save(user("bob", false));
    }

    private User user(String login, boolean owner) {
        User u = new User();
        u.setLogin(login);
        u.setName(login);
        u.setOwner(owner);
        u.setRole(owner ? "owner" : "reader");
        u.setStatus("active");
        u.setPasswordHash(encoder.encode("secret123"));
        u.setCreatedAt(Instant.now());
        u.setUpdatedAt(Instant.now());
        return u;
    }

    private String body(Map<String, Object> fields) throws Exception {
        return json.writeValueAsString(fields);
    }

    private Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new HashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    // ── 标签归属 ─────────────────────────────────────────────

    @Test
    @WithMockUser(username = "alice", roles = "USER")
    @DisplayName("用户建的标签归自己：detail 只列自己的，改得动自己的")
    void userManagesOwnLabels() throws Exception {
        mvc.perform(post("/api/me/labels").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("name", "alice标签", "color", "ff0000"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.ownerLogin").value("alice"));

        Long id = labels.findByName("alice标签").get().getId();

        mvc.perform(get("/api/me/labels/detail"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].name").value("alice标签"));

        mvc.perform(put("/api/me/labels/" + id).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("name", "alice改名", "color", "00ff00"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("alice改名"));
    }

    @Test
    @DisplayName("用户改不了别人的标签（404）；站长能改所有人的")
    void ownershipEnforcedOnLabels() throws Exception {
        // bob 建一个标签
        Label bobLabel = new Label();
        bobLabel.setName("bob标签");
        bobLabel.setColor("64748b");
        bobLabel.setOwner(users.findByLogin("bob").get());
        Long id = labels.save(bobLabel).getId();

        // alice 改不动 bob 的
        mvc.perform(put("/api/me/labels/" + id).with(csrf()).with(aliceUser())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("name", "被抢", "color", "111111"))))
                .andExpect(status().isNotFound());

        // 站长能改
        mvc.perform(put("/api/admin/labels/" + id).with(csrf()).with(ownerUser())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("name", "站长改的", "color", "222222"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("站长改的"))
                .andExpect(jsonPath("$.ownerLogin").value("bob"));
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor aliceUser() {
        return org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors
                .user("alice").roles("USER");
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor ownerUser() {
        return org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors
                .user("zhuzhengwen").roles("ADMIN", "USER");
    }

    // ── 相册里文章配图标注 ───────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("相册里来自文章的配图带出文章名/编号/作者")
    void photoCarriesArticleInfo() throws Exception {
        User owner = users.findByLogin("zhuzhengwen").get();

        Post p = new Post();
        p.setNumber(101);
        p.setTitle("带图的文章");
        p.setBody("正文里有张图 ![](/uploads/pic.png) 就这样");
        p.setAuthor(owner);
        p.setCreatedAt(Instant.parse("2024-05-01T00:00:00Z"));
        p.setUpdatedAt(Instant.parse("2024-05-01T00:00:00Z"));
        posts.save(p);

        Photo photo = new Photo();
        photo.setUrl("/uploads/pic.png");
        photo.setOwner(owner);
        photo.setCreatedAt(Instant.now());
        photos.save(photo);

        mvc.perform(get("/api/admin/photos"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].articleNumber").value(101))
                .andExpect(jsonPath("$.items[0].articleTitle").value("带图的文章"))
                .andExpect(jsonPath("$.items[0].articleAuthorName").value("zhuzhengwen"));
    }
}
