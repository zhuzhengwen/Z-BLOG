package com.zblog.account;

import com.zblog.domain.Friendship;
import com.zblog.domain.Message;
import com.zblog.domain.Post;
import com.zblog.domain.User;
import com.zblog.repo.FriendshipRepository;
import com.zblog.repo.MessageRepository;
import com.zblog.repo.PostRepository;
import com.zblog.repo.UserRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * 好友、私信、朋友圈的业务逻辑。
 *
 * 越权校验集中在这里：能不能看某人的资料、能不能给某人发消息，都以「是不是好友」
 * 为准，Controller 只管把当前登录者传进来（模式同 MeController + AccountService）。
 */
@Service
@Transactional(readOnly = true)
public class SocialService {

    /** 单条私信长度上限，纯粹防有人贴一整篇进来 */
    private static final int MSG_MAX = 5000;
    /** 搜索/朋友圈的返回条数上限 */
    private static final int SEARCH_LIMIT = 30;

    private final UserRepository users;
    private final FriendshipRepository friendships;
    private final MessageRepository messages;
    private final PostRepository posts;

    public SocialService(UserRepository users, FriendshipRepository friendships,
                         MessageRepository messages, PostRepository posts) {
        this.users = users;
        this.friendships = friendships;
        this.messages = messages;
        this.posts = posts;
    }

    // ── 找人 / 看资料 ───────────────────────────────────────

    /** 按 login 或 name 模糊搜本站用户；排除没设过密码的评论作者和我自己之外照常返回 */
    public List<SocialUserDto> searchUsers(User me, String q) {
        String kw = q == null ? "" : q.trim().toLowerCase();
        if (kw.isEmpty()) return new ArrayList<>();

        List<SocialUserDto> out = new ArrayList<>();
        for (User u : users.findAll()) {
            if (!StringUtils.hasText(u.getPasswordHash())) continue; // 评论作者，不能登录，跳过
            String login = u.getLogin() == null ? "" : u.getLogin().toLowerCase();
            String name = u.getName() == null ? "" : u.getName().toLowerCase();
            if (!login.contains(kw) && !name.contains(kw)) continue;
            out.add(toUserDto(me, u));
            if (out.size() >= SEARCH_LIMIT) break;
        }
        return out;
    }

    public SocialUserDto profileOf(User me, String login) {
        return toUserDto(me, requireUserByLogin(login));
    }

    private SocialUserDto toUserDto(User me, User other) {
        long postCount = posts.countByStateAndAuthorId("open", other.getId());

        if (other.getId().equals(me.getId())) {
            return new SocialUserDto(other, SocialUserDto.SELF, postCount, null);
        }
        Optional<Friendship> edge = friendships.findBetween(me.getId(), other.getId());
        if (!edge.isPresent()) {
            return new SocialUserDto(other, SocialUserDto.NONE, postCount, null);
        }
        Friendship f = edge.get();
        if (Friendship.ACCEPTED.equals(f.getStatus())) {
            return new SocialUserDto(other, SocialUserDto.FRIEND, postCount, null);
        }
        // pending：看方向
        boolean iSent = f.getRequester().getId().equals(me.getId());
        return iSent
                ? new SocialUserDto(other, SocialUserDto.PENDING_OUT, postCount, null)
                : new SocialUserDto(other, SocialUserDto.PENDING_IN, postCount, f.getId());
    }

    // ── 好友关系 ────────────────────────────────────────────

    public List<SocialUserDto> contacts(User me) {
        List<SocialUserDto> out = new ArrayList<>();
        for (Friendship f : friendships.findAcceptedOf(me.getId())) {
            User other = f.getRequester().getId().equals(me.getId()) ? f.getAddressee() : f.getRequester();
            out.add(new SocialUserDto(other, SocialUserDto.FRIEND,
                    posts.countByStateAndAuthorId("open", other.getId()), null));
        }
        return out;
    }

    /** 别人发给我、还没处理的好友请求 */
    public List<SocialUserDto> pendingRequests(User me) {
        List<SocialUserDto> out = new ArrayList<>();
        for (Friendship f : friendships.findByAddresseeIdAndStatusOrderByCreatedAtDesc(me.getId(), Friendship.PENDING)) {
            User from = f.getRequester();
            out.add(new SocialUserDto(from, SocialUserDto.PENDING_IN,
                    posts.countByStateAndAuthorId("open", from.getId()), f.getId()));
        }
        return out;
    }

    @Transactional
    public void requestFriend(User me, String login) {
        User target = requireUserByLogin(login);
        if (target.getId().equals(me.getId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不能加自己为好友");
        }
        Optional<Friendship> existing = friendships.findBetween(me.getId(), target.getId());
        if (existing.isPresent()) {
            Friendship f = existing.get();
            if (Friendship.ACCEPTED.equals(f.getStatus())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "你们已经是好友了");
            }
            // 对方此前正好也申请过我：那就直接成为好友，别再插一条
            if (f.getAddressee().getId().equals(me.getId())) {
                f.setStatus(Friendship.ACCEPTED);
                friendships.save(f);
                return;
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT, "已经申请过了，等对方通过");
        }
        Friendship f = new Friendship();
        f.setRequester(me);
        f.setAddressee(target);
        f.setStatus(Friendship.PENDING);
        f.setCreatedAt(Instant.now());
        f.setUpdatedAt(Instant.now());
        friendships.save(f);
    }

    @Transactional
    public void acceptFriend(User me, Long requestId) {
        Friendship f = friendships.findById(requestId).orElseThrow(
                () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "请求不存在"));
        // 只有被申请的一方能接受
        if (!f.getAddressee().getId().equals(me.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权操作这条请求");
        }
        f.setStatus(Friendship.ACCEPTED);
        friendships.save(f);
    }

    @Transactional
    public void rejectFriend(User me, Long requestId) {
        Friendship f = friendships.findById(requestId).orElseThrow(
                () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "请求不存在"));
        if (!f.getAddressee().getId().equals(me.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权操作这条请求");
        }
        friendships.delete(f);
    }

    /** 删好友，也用于撤回自己发出的申请：两人之间的边直接删掉 */
    @Transactional
    public void removeFriend(User me, String login) {
        User other = requireUserByLogin(login);
        friendships.findBetween(me.getId(), other.getId()).ifPresent(friendships::delete);
    }

    // ── 朋友圈 ──────────────────────────────────────────────

    /**
     * 朋友圈。普通用户看好友（含自己）的已发布文章；
     * 站长看全站所有人的 —— 后台角色本就能看到所有人的内容，朋友圈也一样。
     */
    public List<MomentDto> moments(User me, int page, int perPage) {
        int p = Math.max(1, page);
        int size = perPage <= 0 ? 20 : Math.min(perPage, 50);
        PageRequest pageable = PageRequest.of(p - 1, size);

        List<Post> found;
        if (Roles.isOwner(Roles.effectiveRole(me))) {
            found = posts.findByStateOrderByCreatedAtDesc("open", pageable);
        } else {
            Set<Long> authorIds = new LinkedHashSet<>();
            authorIds.add(me.getId());
            for (Friendship f : friendships.findAcceptedOf(me.getId())) {
                authorIds.add(f.getRequester().getId());
                authorIds.add(f.getAddressee().getId());
            }
            found = posts.findMoments(authorIds, pageable);
        }

        List<MomentDto> out = new ArrayList<>(found.size());
        for (Post post : found) {
            out.add(new MomentDto(post, excerpt(post.getBody(), 80)));
        }
        return out;
    }

    // ── 私信 ────────────────────────────────────────────────

    public long unreadCount(User me) {
        return messages.countByRecipientIdAndReadAtIsNull(me.getId());
    }

    /** 会话列表：把我参与的消息折叠成「每个对端最新一条 + 未读数」 */
    public List<ConversationDto> conversations(User me) {
        List<Message> all = messages.involving(me.getId());

        // involving 已按时间倒序：每个对端第一次遇到的就是最新一条。
        // 先一趟数出每个对端的未读，再按最新顺序拼 DTO。
        java.util.Map<Long, Long> unreadByPeer = new java.util.HashMap<>();
        for (Message m : all) {
            if (!m.getSender().getId().equals(me.getId()) && m.getReadAt() == null) {
                unreadByPeer.merge(m.getSender().getId(), 1L, Long::sum);
            }
        }

        Set<Long> seen = new HashSet<>();
        List<ConversationDto> out = new ArrayList<>();
        for (Message m : all) {
            boolean iSent = m.getSender().getId().equals(me.getId());
            User peer = iSent ? m.getRecipient() : m.getSender();
            if (!seen.add(peer.getId())) continue; // 这个对端的最新一条已经收过
            out.add(new ConversationDto(peer, m.getBody(), m.getCreatedAt().toString(),
                    iSent, unreadByPeer.getOrDefault(peer.getId(), 0L)));
        }
        return out;
    }

    /** 拉某个好友的聊天记录，顺手把对方发来的未读标记已读 */
    @Transactional
    public List<MessageDto> conversation(User me, String login) {
        User peer = requireFriend(me, login);
        messages.markRead(me.getId(), peer.getId(), Instant.now());

        List<Message> list = messages.conversation(me.getId(), peer.getId());
        List<MessageDto> out = new ArrayList<>(list.size());
        for (Message m : list) out.add(new MessageDto(m, me.getId()));
        return out;
    }

    @Transactional
    public MessageDto sendMessage(User me, String toLogin, String body) {
        User peer = requireFriend(me, toLogin);
        String text = body == null ? "" : body.trim();
        if (text.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "消息不能为空");
        }
        if (text.length() > MSG_MAX) text = text.substring(0, MSG_MAX);

        Message m = new Message();
        m.setSender(me);
        m.setRecipient(peer);
        m.setBody(text);
        m.setCreatedAt(Instant.now());
        m.setReadAt(null);
        messages.save(m);
        return new MessageDto(m, me.getId());
    }

    // ── 内部 ────────────────────────────────────────────────

    private User requireUserByLogin(String login) {
        return users.findByLogin(AccountService.normalizeLogin(login)).orElseThrow(
                () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "用户不存在"));
    }

    /** 取出对方并确认是好友，否则拒绝 —— 只有好友之间能聊天 */
    private User requireFriend(User me, String login) {
        User other = requireUserByLogin(login);
        Optional<Friendship> edge = friendships.findBetween(me.getId(), other.getId());
        if (!edge.isPresent() || !Friendship.ACCEPTED.equals(edge.get().getStatus())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "你们还不是好友");
        }
        return other;
    }

    /** 抹掉 Markdown 记号压成一行，和前端 utils/format.js#excerpt 逻辑一致 */
    private static String excerpt(String markdown, int maxLen) {
        if (markdown == null) return "";
        String text = markdown
                .replaceAll("(?s)```.*?```", " ")
                .replaceAll("!\\[[^\\]]*\\]\\([^)]*\\)", " ")
                .replaceAll("\\[([^\\]]+)\\]\\([^)]*\\)", "$1")
                .replaceAll("(?m)^#{1,6}\\s+", "")
                .replaceAll("[*_`>~\\-]", "")
                .replaceAll("\\s+", " ")
                .trim();
        return text.length() > maxLen ? text.substring(0, maxLen) + "…" : text;
    }
}
