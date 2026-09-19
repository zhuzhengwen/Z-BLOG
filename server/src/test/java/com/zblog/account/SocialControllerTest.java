package com.zblog.account;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jayway.jsonpath.JsonPath;
import com.zblog.domain.Label;
import com.zblog.domain.Post;
import com.zblog.domain.User;
import com.zblog.repo.FriendshipRepository;
import com.zblog.repo.LabelRepository;
import com.zblog.repo.MessageRepository;
import com.zblog.repo.PostRepository;
import com.zblog.repo.UserRepository;

import java.util.LinkedHashSet;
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
import java.util.Collections;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * 社交层：加好友 → 接受 → 私信 → 未读计数，以及「只有好友能聊」「朋友圈只含好友」。
 *
 * @WithMockUser 只放身份进 SecurityContext，AccountStatusFilter 每个请求都回库
 * 查状态（见记忆），所以每个 mock 用户都得先 seed 一条 active 且有密码的真实行。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SocialControllerTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired PostRepository posts;
    @Autowired FriendshipRepository friendships;
    @Autowired MessageRepository messages;
    @Autowired LabelRepository labels;
    @Autowired ObjectMapper json;

    private static final String BASE = "/api/me/social";

    @BeforeEach
    void seed() {
        messages.deleteAll();
        friendships.deleteAll();
        posts.deleteAll();
        labels.deleteAll();
        users.deleteAll();

        seedUser("alice", "Alice");
        User bob = seedUser("bob", "Bob");
        User carol = seedUser("carol", "Carol");

        Label essay = new Label();
        essay.setName("随笔");
        essay.setColor("2563eb");
        labels.save(essay);

        seedPost(bob, 101, "Bob 的第一篇", essay);
        seedPost(carol, 102, "陌生人 Carol 的文章");
    }

    private User seedUser(String login, String name) {
        User u = new User();
        u.setLogin(login);
        u.setName(name);
        u.setPasswordHash("$2a$10$notarealhash");
        u.setStatus(Roles.ACTIVE);
        u.setRole(Roles.READER);
        u.setOwner(false);
        return users.save(u);
    }

    private void seedPost(User author, int number, String title, Label... withLabels) {
        Post p = new Post();
        p.setNumber(number);
        p.setTitle(title);
        p.setBody("正文内容");
        p.setState("open");
        p.setAuthor(author);
        if (withLabels.length > 0) {
            p.setLabels(new LinkedHashSet<>(java.util.Arrays.asList(withLabels)));
        }
        p.setCreatedAt(Instant.now());
        p.setUpdatedAt(Instant.now());
        posts.save(p);
    }

    private String jsonBody(Object o) throws Exception {
        return json.writeValueAsString(o);
    }

    // ── 完整流程 ──────────────────────────────────────────

    @Test
    @DisplayName("加好友 → 接受 → 发消息 → 对方未读 +1")
    void fullFlow() throws Exception {
        // alice 申请加 bob
        asUser("alice", post(BASE + "/requests").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(jsonBody(Collections.singletonMap("login", "bob"))))
                .andExpect(status().isOk());

        // bob 看到一条待处理请求，拿到 requestId
        String reqJson = mvc.perform(get(BASE + "/requests")
                        .with(user("bob")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].login").value("alice"))
                .andExpect(jsonPath("$[0].relation").value("pending_in"))
                .andReturn().getResponse().getContentAsString();
        int requestId = JsonPath.read(reqJson, "$[0].requestId");

        // bob 接受
        mvc.perform(post(BASE + "/requests/" + requestId + "/accept").with(csrf()).with(user("bob")))
                .andExpect(status().isOk());

        // alice 的通讯录里出现 bob
        mvc.perform(get(BASE + "/contacts").with(user("alice")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].login").value("bob"))
                .andExpect(jsonPath("$[0].relation").value("friend"));

        // alice 给 bob 发消息
        mvc.perform(post(BASE + "/messages").with(csrf()).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonBody(msg("bob", "在吗"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.body").value("在吗"))
                .andExpect(jsonPath("$.mine").value(true));

        // bob 未读 +1
        mvc.perform(get(BASE + "/unread").with(user("bob")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unread").value(1));

        // bob 打开会话后，未读清零
        mvc.perform(get(BASE + "/messages/alice").with(user("bob")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].mine").value(false)); // 对 bob 来说这条不是自己发的
        mvc.perform(get(BASE + "/unread").with(user("bob")))
                .andExpect(jsonPath("$.unread").value(0));
    }

    @Test
    @DisplayName("增量拉取：after=最后一条 id 只返回更新的消息，仍标记已读")
    void incrementalFetchAfterCursor() throws Exception {
        friendMe("alice", "bob");

        String first = mvc.perform(post(BASE + "/messages").with(csrf()).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonBody(msg("bob", "第一条"))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        long firstId = json.readTree(first).get("id").asLong();

        mvc.perform(post(BASE + "/messages").with(csrf()).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonBody(msg("bob", "第二条"))))
                .andExpect(status().isOk());

        // bob 用第一条 id 做游标：只应拿到「第二条」
        mvc.perform(get(BASE + "/messages/bob").with(user("alice")).param("after", String.valueOf(firstId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].body").value("第二条"));

        // 不带 after 仍是全量
        mvc.perform(get(BASE + "/messages/bob").with(user("alice")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        // 增量拉取同样把对方发来的未读标记已读
        mvc.perform(post(BASE + "/messages").with(csrf()).with(user("bob"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonBody(msg("alice", "收到"))))
                .andExpect(status().isOk());
        mvc.perform(get(BASE + "/unread").with(user("alice")))
                .andExpect(jsonPath("$.unread").value(1));
        long third = messages.count(); // 3 条
        assertThat(third).isEqualTo(3);
        mvc.perform(get(BASE + "/messages/bob").with(user("alice")).param("after", String.valueOf(firstId)))
                .andExpect(status().isOk());
        mvc.perform(get(BASE + "/unread").with(user("alice")))
                .andExpect(jsonPath("$.unread").value(0));
    }

    @Test
    @DisplayName("不是好友不能发消息：403")
    void cannotMessageStranger() throws Exception {
        mvc.perform(post(BASE + "/messages").with(csrf()).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonBody(msg("carol", "你好"))))
                .andExpect(status().isForbidden());
        assertThat(messages.count()).isZero();
    }

    @Test
    @DisplayName("朋友圈只含好友（+自己）的文章，不含陌生人")
    void momentsOnlyFriends() throws Exception {
        // 先让 alice 和 bob 成为好友
        friendMe("alice", "bob");

        mvc.perform(get(BASE + "/moments").with(user("alice")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.authorLogin=='bob')]").exists())
                .andExpect(jsonPath("$[?(@.authorLogin=='carol')]").doesNotExist())
                // 卡片带上文章的标签
                .andExpect(jsonPath("$[?(@.authorLogin=='bob')].labels[0]").value("随笔"));
    }

    @Test
    @DisplayName("朋友圈摘要保留正文的换行，不压成一行")
    void momentExcerptKeepsLineBreaks() throws Exception {
        friendMe("alice", "bob");

        Post p = posts.findByNumber(101).orElseThrow(AssertionError::new);
        p.setBody("第一行文字\n第二行文字\n\n\n空行之后的第三行");
        posts.save(p);

        mvc.perform(get(BASE + "/moments").with(user("alice")))
                .andExpect(status().isOk())
                // 换行留着，连着的空行压成一个换行
                .andExpect(jsonPath("$[?(@.authorLogin=='bob')].excerpt")
                        .value("第一行文字\n第二行文字\n空行之后的第三行"));
    }

    @Test
    @DisplayName("站长的朋友圈能看到所有人的文章，无需互为好友")
    void ownerSeesEveryoneMoments() throws Exception {
        User dave = seedUser("dave", "Dave");
        dave.setOwner(true);
        users.save(dave);

        // dave 和谁都不是好友，但身为站长应看到 bob、carol 的文章
        mvc.perform(get(BASE + "/moments").with(user("dave")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.authorLogin=='bob')]").exists())
                .andExpect(jsonPath("$[?(@.authorLogin=='carol')]").exists());
    }

    @Test
    @DisplayName("搜索用户，标注与我的关系")
    void searchAnnotatesRelation() throws Exception {
        mvc.perform(get(BASE + "/users").param("q", "bob").with(user("alice")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].login").value("bob"))
                .andExpect(jsonPath("$[0].relation").value("none"));
    }

    // ── 评论 / 回复 ──────────────────────────────────────

    @Test
    @DisplayName("评论 → 回复 → 列表读到 parentId / replyTo")
    void commentAndReply() throws Exception {
        // alice 评论 bob 的文章 101（修复前这里 GET 列表会因 LAZY author 500）
        String topJson = mvc.perform(post(BASE + "/posts/101/comments").with(csrf()).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonBody(Collections.singletonMap("body", "写得不错"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.body").value("写得不错"))
                .andExpect(jsonPath("$.parentId").value(org.hamcrest.Matchers.nullValue()))
                .andReturn().getResponse().getContentAsString();
        int topId = JsonPath.read(topJson, "$.id");

        // bob 回复 alice：带上 parentId
        java.util.Map<String, Object> reply = new java.util.HashMap<>();
        reply.put("body", "谢谢！");
        reply.put("parentId", topId);
        mvc.perform(post(BASE + "/posts/101/comments").with(csrf()).with(user("bob"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonBody(reply)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.body").value("谢谢！"))
                .andExpect(jsonPath("$.parentId").value(topId))
                .andExpect(jsonPath("$.replyTo").value("Alice"));

        // 两条都在列表里，回复带着指向顶层的关系
        mvc.perform(get(BASE + "/posts/101/comments").with(user("alice")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].parentId").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$[1].parentId").value(topId))
                .andExpect(jsonPath("$[1].replyTo").value("Alice"));
    }

    @Test
    @DisplayName("回复不存在的评论：404")
    void replyToMissingComment() throws Exception {
        java.util.Map<String, Object> body = new java.util.HashMap<>();
        body.put("body", "ddos");
        body.put("parentId", 99999L);
        mvc.perform(post(BASE + "/posts/101/comments").with(csrf()).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonBody(body)))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("拿别处评论的 id 回复这篇文章：400")
    void replyAcrossPostsRejected() throws Exception {
        // alice 先在 carol 的文章 102 下评论一条
        String foreign = mvc.perform(post(BASE + "/posts/102/comments").with(csrf()).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonBody(Collections.singletonMap("body", "路过"))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        int foreignId = JsonPath.read(foreign, "$.id");

        // 拿着 102 的评论 id 去 101 下回复 —— 拒绝
        java.util.Map<String, Object> body = new java.util.HashMap<>();
        body.put("body", "串门");
        body.put("parentId", foreignId);
        mvc.perform(post(BASE + "/posts/101/comments").with(csrf()).with(user("bob"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonBody(body)))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("空评论：400")
    void emptyCommentRejected() throws Exception {
        mvc.perform(post(BASE + "/posts/101/comments").with(csrf()).with(user("alice"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonBody(Collections.singletonMap("body", "   "))))
                .andExpect(status().isBadRequest());
    }

    // ── 小工具 ────────────────────────────────────────────

    private java.util.Map<String, String> msg(String to, String body) {
        java.util.Map<String, String> m = new java.util.HashMap<>();
        m.put("to", to);
        m.put("body", body);
        return m;
    }

    /** 直接建一条 accepted 边，跳过请求/接受两步 */
    private void friendMe(String a, String b) {
        User ua = users.findByLogin(a).get();
        User ub = users.findByLogin(b).get();
        com.zblog.domain.Friendship f = new com.zblog.domain.Friendship();
        f.setRequester(ua);
        f.setAddressee(ub);
        f.setStatus(com.zblog.domain.Friendship.ACCEPTED);
        f.setCreatedAt(Instant.now());
        f.setUpdatedAt(Instant.now());
        friendships.save(f);
    }

    private org.springframework.test.web.servlet.ResultActions asUser(
            String login, org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder rb) throws Exception {
        return mvc.perform(rb.with(user(login)));
    }

    /** @WithMockUser 的编程版：带 ROLE_USER 的会话身份 */
    private static org.springframework.test.web.servlet.request.RequestPostProcessor user(String login) {
        return org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors
                .user(login).roles("USER");
    }
}
