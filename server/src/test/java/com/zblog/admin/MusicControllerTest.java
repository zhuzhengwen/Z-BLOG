package com.zblog.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zblog.domain.User;
import com.zblog.repo.MusicTrackRepository;
import com.zblog.repo.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 音乐播放器：空间隔离 + 审核 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class MusicControllerTest {

    @Autowired MockMvc mvc;
    @Autowired MusicTrackRepository tracks;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void seed() {
        // @SpringBootTest 复用同一个缓存上下文，H2 库在各测试类之间是共享的，
        // 别的类跑完可能留下引用 users 的行（posts.author_id 等）。关掉引用完整性
        // 后清空这些「内容表」，避免 users.deleteAll() 撞上外键，也不受跑测顺序影响。
        // 注意不动 pages/menus/labels —— 那些有迁移预置的行（如 home 页），
        // 别的测试类依赖它们存在，清掉会误伤。
        jdbc.execute("SET REFERENTIAL_INTEGRITY FALSE");
        for (String t : new String[]{"music_tracks", "post_likes", "comments", "posts",
                                      "photos", "friendships", "messages", "users"}) {
            jdbc.execute("delete from " + t);
        }
        jdbc.execute("SET REFERENTIAL_INTEGRITY TRUE");

        users.save(user("zhuzhengwen", true));   // 站长
        users.save(user("alice", false));         // 注册用户
        users.save(user("bob", false));           // 另一个注册用户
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

    // ── 站长 ────────────────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("站长上传的歌直接通过审核，出现在前台播放器里")
    void ownerUploadIsApprovedAndPublic() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "song.mp3", "audio/mpeg", new byte[]{1, 2, 3});

        mvc.perform(multipart("/api/admin/music/upload").file(file).with(csrf())
                        .param("title", "夜曲").param("artist", "周杰伦"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("approved"))
                .andExpect(jsonPath("$.title").value("夜曲"))
                .andExpect(jsonPath("$.url").value(org.hamcrest.Matchers.startsWith("/uploads/music/")));

        // 前台播放器（站长空间，不带 u）读得到
        mvc.perform(get("/api/site/music"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tracks.length()").value(1))
                .andExpect(jsonPath("$.tracks[0].title").value("夜曲"))
                .andExpect(jsonPath("$.autoplay").value(true));
    }

    // ── 隔离 + 审核 ─────────────────────────────────────────

    @Test
    @WithMockUser(username = "alice", roles = "USER")
    @DisplayName("注册用户上传落 pending，审核通过前不进前台播放器")
    void userUploadPendingUntilApproved() throws Exception {
        mvc.perform(post("/api/me/music").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("url", "https://cdn.example.com/a.mp3", "title", "我的歌"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("pending"));

        // 本人在自己歌单里看得到（含 pending）
        mvc.perform(get("/api/me/music"))
                .andExpect(jsonPath("$.items.length()").value(1));

        // 前台播放器（alice 空间）审核前拿不到
        mvc.perform(get("/api/site/music").param("u", "alice"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tracks.length()").value(0));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("站长的管理列表能看到所有人的歌（含用户投稿）；审核队列也看得到，通过后进用户空间")
    void adminListShowsAllUsersTracks() throws Exception {
        // 直接建一首 alice 的 pending 投稿
        com.zblog.domain.MusicTrack t = new com.zblog.domain.MusicTrack();
        t.setOwner(users.findByLogin("alice").get());
        t.setUrl("https://cdn.example.com/a.mp3");
        t.setTitle("投稿歌");
        t.setStatus(com.zblog.domain.MusicTrack.PENDING);
        t.setCreatedAt(Instant.now());
        Long id = tracks.save(t).getId();

        // 站长的管理列表：现在能看到别人的投稿（全站视角），标出投稿人
        mvc.perform(get("/api/admin/music"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].owner").value("alice"))
                .andExpect(jsonPath("$.pendingCount").value(1));

        // 审核队列：看得到
        mvc.perform(get("/api/admin/music/pending"))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].owner").value("alice"));

        // 通过审核
        mvc.perform(post("/api/admin/music/" + id + "/approve").with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("approved"));

        // 现在出现在 alice 的前台播放器里，且仍不在站长的前台播放器
        mvc.perform(get("/api/site/music").param("u", "alice"))
                .andExpect(jsonPath("$.tracks.length()").value(1));
        mvc.perform(get("/api/site/music"))
                .andExpect(jsonPath("$.tracks.length()").value(0));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("站长能删别人的歌（全站管理）")
    void adminCanDeleteOthersTrack() throws Exception {
        com.zblog.domain.MusicTrack t = new com.zblog.domain.MusicTrack();
        t.setOwner(users.findByLogin("alice").get());
        t.setUrl("https://cdn.example.com/a.mp3");
        t.setStatus(com.zblog.domain.MusicTrack.APPROVED);
        t.setCreatedAt(Instant.now());
        Long id = tracks.save(t).getId();

        mvc.perform(delete("/api/admin/music/" + id).with(csrf()))
                .andExpect(status().isOk());
    }

    @Test
    @WithMockUser(username = "alice", roles = "USER")
    @DisplayName("用户改不了别人的歌：404")
    void userCannotTouchOthersTrack() throws Exception {
        com.zblog.domain.MusicTrack t = new com.zblog.domain.MusicTrack();
        t.setOwner(users.findByLogin("bob").get());
        t.setUrl("https://cdn.example.com/b.mp3");
        t.setStatus(com.zblog.domain.MusicTrack.APPROVED);
        t.setCreatedAt(Instant.now());
        Long id = tracks.save(t).getId();

        mvc.perform(delete("/api/me/music/" + id).with(csrf()))
                .andExpect(status().isNotFound());
        assertThat(tracks.existsById(id)).isTrue();
    }

    // ── 自动播放开关 ────────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("关掉自动播放后，前台播放器读到 autoplay=false")
    void autoplayToggle() throws Exception {
        mvc.perform(put("/api/admin/music/autoplay").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("autoplay", false))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.autoplay").value(false));

        mvc.perform(get("/api/site/music"))
                .andExpect(jsonPath("$.autoplay").value(false));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("上传非音频扩展名：400")
    void rejectsNonAudio() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "evil.html", "text/html", new byte[]{1});
        mvc.perform(multipart("/api/admin/music/upload").file(file).with(csrf()))
                .andExpect(status().isBadRequest());
    }
}
