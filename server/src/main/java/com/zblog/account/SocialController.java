package com.zblog.account;

import com.zblog.api.dto.CommentDto;
import com.zblog.domain.User;
import org.springframework.web.bind.annotation.*;

import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * 手机 App 的社交层：通讯录、朋友圈、私信。
 *
 * 全部挂在 /api/me/social 之下 —— SecurityConfig 里 /api/me/** 已是 hasRole('USER')，
 * 任意登录用户（站长和 reader）都能用，无需改安全配置。当前登录者由
 * accounts.requireUser() 取出交给 SocialService，越权判断在 Service 层。
 */
@RestController
@RequestMapping("/api/me/social")
public class SocialController {

    private final AccountService accounts;
    private final SocialService social;

    public SocialController(AccountService accounts, SocialService social) {
        this.accounts = accounts;
        this.social = social;
    }

    // ── 找人 / 资料 ─────────────────────────────────────────

    @GetMapping("/users")
    public List<SocialUserDto> search(@RequestParam(required = false) String q) {
        return social.searchUsers(accounts.requireUser(), q);
    }

    @GetMapping("/users/{login}")
    public SocialUserDto profile(@PathVariable String login) {
        return social.profileOf(accounts.requireUser(), login);
    }

    // ── 好友 ────────────────────────────────────────────────

    @GetMapping("/contacts")
    public List<SocialUserDto> contacts() {
        return social.contacts(accounts.requireUser());
    }

    @GetMapping("/requests")
    public List<SocialUserDto> requests() {
        return social.pendingRequests(accounts.requireUser());
    }

    @PostMapping("/requests")
    public Map<String, Object> addFriend(@RequestBody LoginBody body) {
        social.requestFriend(accounts.requireUser(), body == null ? null : body.getLogin());
        return ok();
    }

    @PostMapping("/requests/{id}/accept")
    public Map<String, Object> accept(@PathVariable Long id) {
        social.acceptFriend(accounts.requireUser(), id);
        return ok();
    }

    @PostMapping("/requests/{id}/reject")
    public Map<String, Object> reject(@PathVariable Long id) {
        social.rejectFriend(accounts.requireUser(), id);
        return ok();
    }

    @DeleteMapping("/friends/{login}")
    public Map<String, Object> removeFriend(@PathVariable String login) {
        social.removeFriend(accounts.requireUser(), login);
        return ok();
    }

    // ── 朋友圈 ──────────────────────────────────────────────

    @GetMapping("/moments")
    public List<MomentDto> moments(@RequestParam(defaultValue = "1") int page,
                                   @RequestParam(name = "per_page", defaultValue = "20") int perPage) {
        return social.moments(accounts.requireUser(), page, perPage);
    }

    /** 某个用户的朋友圈（只看 ta 自己发的文章） */
    @GetMapping("/users/{login}/moments")
    public List<MomentDto> userMoments(@PathVariable String login,
                                       @RequestParam(defaultValue = "1") int page,
                                       @RequestParam(name = "per_page", defaultValue = "20") int perPage) {
        return social.userMoments(accounts.requireUser(), login, page, perPage);
    }

    // ── 点赞 / 评论：给朋友圈卡片上的按钮 ───────────────────

    @PostMapping("/posts/{number}/like")
    public Map<String, Object> like(@PathVariable int number) {
        return social.likePost(accounts.requireUser(), number);
    }

    @DeleteMapping("/posts/{number}/like")
    public Map<String, Object> unlike(@PathVariable int number) {
        return social.unlikePost(accounts.requireUser(), number);
    }

    @GetMapping("/posts/{number}/comments")
    public List<CommentDto> listComments(@PathVariable int number) {
        return social.listComments(accounts.requireUser(), number);
    }

    @PostMapping("/posts/{number}/comments")
    public CommentDto addComment(@PathVariable int number, @RequestBody CommentBody body) {
        return social.addComment(accounts.requireUser(), number,
                body == null ? null : body.getBody(),
                body == null ? null : body.getParentId());
    }

    /**
     * 别人在我文章上的最近互动（点赞/评论），App 轮询做通知栏提醒。
     * since 传上次见过的最新时间（ISO）；不传就取最近一批供客户端建基线。
     */
    @GetMapping("/activity")
    public List<ActivityDto> activity(@RequestParam(required = false) String since) {
        java.time.Instant from = null;
        if (since != null && !since.isEmpty()) {
            try { from = java.time.Instant.parse(since); } catch (Exception ignore) { from = null; }
        }
        return social.myActivity(accounts.requireUser(), from, 30);
    }

    // ── 私信 ────────────────────────────────────────────────

    @GetMapping("/conversations")
    public List<ConversationDto> conversations() {
        return social.conversations(accounts.requireUser());
    }

    @GetMapping("/messages/{login}")
    public List<MessageDto> messages(@PathVariable String login,
                                     @RequestParam(required = false) Long after) {
        return social.conversation(accounts.requireUser(), login, after);
    }

    @PostMapping("/messages")
    public MessageDto send(@RequestBody SendBody body) {
        User me = accounts.requireUser();
        return social.sendMessage(me, body == null ? null : body.getTo(), body == null ? null : body.getBody());
    }

    @GetMapping("/unread")
    public Map<String, Object> unread() {
        return Collections.singletonMap("unread", social.unreadCount(accounts.requireUser()));
    }

    // ── 请求体 ──────────────────────────────────────────────

    public static class LoginBody {
        private String login;
        public String getLogin()       { return login; }
        public void setLogin(String v) { this.login = v; }
    }

    public static class CommentBody {
        private String body;
        /** 非空 = 回复这条评论（朋友圈两层评论的下一层） */
        private Long parentId;
        public String getBody()        { return body; }
        public void setBody(String v)  { this.body = v; }
        public Long getParentId()        { return parentId; }
        public void setParentId(Long v)  { this.parentId = v; }
    }

    public static class SendBody {
        private String to;
        private String body;
        public String getTo()          { return to; }
        public void setTo(String v)    { this.to = v; }
        public String getBody()        { return body; }
        public void setBody(String v)  { this.body = v; }
    }

    private static Map<String, Object> ok() {
        return Collections.singletonMap("ok", Boolean.TRUE);
    }
}
