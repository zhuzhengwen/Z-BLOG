package com.zblog.account;

import com.zblog.domain.Comment;
import com.zblog.domain.Friendship;
import com.zblog.domain.Message;
import com.zblog.domain.Post;
import com.zblog.domain.PostLike;
import com.zblog.domain.User;
import com.zblog.repo.CommentRepository;
import com.zblog.repo.FriendshipRepository;
import com.zblog.repo.MessageRepository;
import com.zblog.repo.PostLikeRepository;
import com.zblog.repo.PostRepository;
import com.zblog.repo.UserRepository;
import com.zblog.api.dto.CommentDto;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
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
    private final PostLikeRepository likes;
    private final CommentRepository comments;

    public SocialService(UserRepository users, FriendshipRepository friendships,
                         MessageRepository messages, PostRepository posts,
                         PostLikeRepository likes, CommentRepository comments) {
        this.users = users;
        this.friendships = friendships;
        this.messages = messages;
        this.posts = posts;
        this.likes = likes;
        this.comments = comments;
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

        return toMoments(found, me);
    }

    /**
     * 某个用户的朋友圈（只看 ta 自己发的已发布文章）。
     * 不需要登录者是好友关系 —— 资料页点进去看朋友圈，跟博客一样公开可见。
     * viewer 用于计算「我点没点过赞」，可为 null（未登录场景不发生，但安全兜底）。
     */
    public List<MomentDto> userMoments(User viewer, String login, int page, int perPage) {
        User user = users.findByLogin(login)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "用户不存在"));

        int p = Math.max(1, page);
        int size = perPage <= 0 ? 20 : Math.min(perPage, 50);
        PageRequest pageable = PageRequest.of(p - 1, size);

        List<Post> found = posts.findMoments(Collections.singleton(user.getId()), pageable);
        return toMoments(found, viewer);
    }

    /**
     * 把一批 Post 拼成带互动数的 MomentDto 列表：
     * 一次问一批文章的点赞总数和评论总数，再一次问「我点过赞的那些」——
     * 避免逐张查 N 次库。
     */
    private List<MomentDto> toMoments(List<Post> found, User viewer) {
        List<MomentDto> out = new ArrayList<>(found.size());
        if (found.isEmpty()) return out;

        List<Long> postIds = new ArrayList<>(found.size());
        for (Post p : found) postIds.add(p.getId());

        Map<Long, Long> likeCount = new HashMap<>();
        for (Object[] row : likes.countByPostIds(postIds)) {
            likeCount.put((Long) row[0], (Long) row[1]);
        }
        Map<Long, Long> commentCount = new HashMap<>();
        for (Object[] row : comments.countByPostIds(postIds)) {
            commentCount.put((Long) row[0], (Long) row[1]);
        }
        Set<Long> myLikes = new HashSet<>();
        if (viewer != null) {
            myLikes.addAll(likes.findLikedPostIds(viewer.getId(), postIds));
        }

        for (Post post : found) {
            long lc = likeCount.getOrDefault(post.getId(), 0L);
            long cc = commentCount.getOrDefault(post.getId(), 0L);
            boolean liked = myLikes.contains(post.getId());
            out.add(new MomentDto(post, excerpt(post.getBody(), 80), lc, liked, cc));
        }
        return out;
    }

    // ── 点赞 ────────────────────────────────────────────────

    /** 给某篇文章点赞（幂等：已点过则原样返回） */
    @Transactional
    public Map<String, Object> likePost(User me, int number) {
        Post post = requireVisiblePost(me, number);
        if (!likes.existsByUserIdAndPostId(me.getId(), post.getId())) {
            PostLike pl = new PostLike();
            pl.setUser(me);
            pl.setPost(post);
            pl.setCreatedAt(Instant.now());
            likes.save(pl);
        }
        return likeState(me, post);
    }

    /** 取消赞。幂等：没点过也照样返回状态 */
    @Transactional
    public Map<String, Object> unlikePost(User me, int number) {
        Post post = requireVisiblePost(me, number);
        likes.deleteByUserAndPost(me.getId(), post.getId());
        return likeState(me, post);
    }

    private Map<String, Object> likeState(User me, Post post) {
        Map<String, Object> body = new HashMap<>();
        body.put("liked", likes.existsByUserIdAndPostId(me.getId(), post.getId()));
        body.put("likeCount", likes.countByPostId(post.getId()));
        return body;
    }

    // ── 评论 ────────────────────────────────────────────────

    /**
     * 登录用户在朋友圈直接发一条评论。审核默认放行（跟站长后台评论口径一致）。
     * parentId 非空时是回复：要求被回复的评论存在且属于同一篇文章。
     * DTO 转换必须在事务里做完 —— Comment.author 是 LAZY，出事务后再访问会
     * LazyInitializationException（这是「评论会报错」的根因）。
     */
    @Transactional
    public CommentDto addComment(User me, int number, String body, Long parentId) {
        String text = body == null ? "" : body.trim();
        if (text.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "评论不能为空");
        }
        if (text.length() > MSG_MAX) text = text.substring(0, MSG_MAX);

        Post post = requireVisiblePost(me, number);

        Comment c = new Comment();
        c.setPost(post);
        c.setAuthor(me);
        c.setBody(text);
        c.setApproved(true);
        if (parentId != null) {
            Comment parent = comments.findById(parentId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "被回复的评论不存在"));
            // 朋友圈抽屉里点开的是同一篇文章，回复串到别的文章下没有任何意义
            if (!parent.getPost().getId().equals(post.getId())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "只能回复这篇文章下的评论");
            }
            c.setParent(parent);
        }
        Instant now = Instant.now();
        c.setCreatedAt(now);
        c.setUpdatedAt(now);
        return CommentDto.of(comments.save(c));
    }

    /** 某篇文章的已审评论列表。同样在事务内转 DTO，避免 LAZY author 出错 */
    @Transactional(readOnly = true)
    public List<CommentDto> listComments(User me, int number) {
        Post post = requireVisiblePost(me, number);
        List<Comment> list = comments.findByPostIdAndApprovedTrueOrderByCreatedAtAsc(post.getId());
        List<CommentDto> out = new ArrayList<>(list.size());
        for (Comment c : list) out.add(CommentDto.of(c));
        return out;
    }

    /**
     * 别人在我文章上的最近互动（点赞 + 评论），给 App 拉去做通知栏提醒。
     * since 之后的才算「新」；传 null 就取最近的一批（客户端首轮建基线用）。
     * 事务内完成 DTO 转换 —— actor / post 都是 LAZY。
     */
    @Transactional(readOnly = true)
    public List<ActivityDto> myActivity(User me, Instant since, int limit) {
        Instant from = since == null ? Instant.EPOCH : since;
        PageRequest pageable = PageRequest.of(0, Math.max(1, Math.min(limit, 50)));

        List<ActivityDto> out = new ArrayList<>();

        for (Comment c : comments.findRecentOnAuthorPosts(me.getId(), from, pageable)) {
            User a = c.getAuthor();
            Post p = c.getPost();
            out.add(new ActivityDto("comment",
                    p.getNumber() == null ? 0 : p.getNumber(),
                    p.getTitle() == null ? "" : p.getTitle(),
                    actorName(a), a == null ? "" : a.getLogin(),
                    a == null || a.getAvatarUrl() == null ? "" : a.getAvatarUrl(),
                    excerpt(c.getBody(), 60),
                    c.getCreatedAt().toString()));
        }

        for (PostLike pl : likes.findRecentOnAuthorPosts(me.getId(), from, pageable)) {
            User a = pl.getUser();
            Post p = pl.getPost();
            out.add(new ActivityDto("like",
                    p.getNumber() == null ? 0 : p.getNumber(),
                    p.getTitle() == null ? "" : p.getTitle(),
                    actorName(a), a == null ? "" : a.getLogin(),
                    a == null || a.getAvatarUrl() == null ? "" : a.getAvatarUrl(),
                    "",
                    pl.getCreatedAt().toString()));
        }

        // 两路合并后按时间倒序，截到 limit
        out.sort((x, y) -> y.getCreatedAt().compareTo(x.getCreatedAt()));
        return out.size() > limit ? out.subList(0, limit) : out;
    }

    private static String actorName(User u) {
        if (u == null) return "有人";
        return StringUtils.hasText(u.getName()) ? u.getName() : u.getLogin();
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
        return conversation(me, login, null);
    }

    /**
     * 拉某个好友的聊天记录，顺手把对方发来的未读标记已读。
     *
     * after 非空时只取 id 比它大的消息（聊天页每几秒轮询增量拉取用），
     * 避免每次把整段历史重新传一遍。首次进入会话传 null 取全量。
     */
    @Transactional
    public List<MessageDto> conversation(User me, String login, Long after) {
        User peer = requireFriend(me, login);

        // 先取记录、并按「此刻的已读状态」构建 DTO（unread 才准），再把未读标记已读。
        List<Message> list = after == null
                ? messages.conversation(me.getId(), peer.getId())
                : messages.conversationAfter(me.getId(), peer.getId(), after);
        List<MessageDto> out = new ArrayList<>(list.size());
        for (Message m : list) out.add(new MessageDto(m, me.getId()));

        messages.markRead(me.getId(), peer.getId(), Instant.now());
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

    /**
     * 取一篇文章，并确认当前访问者能看到它。
     *
     * 已发布对所有登录用户开放；草稿（state != open）只有作者本人和站长能碰 ——
     * 否则任何注册用户拿连续编号就能给别人未发布的文章点赞、评论、读评论。
     * 不可见时回 404 而非 403，不泄露「这个编号有文章」。
     */
    private Post requireVisiblePost(User me, int number) {
        Post post = posts.findByNumber(number)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "文章不存在"));
        if (!"open".equals(post.getState())) {
            boolean owner = Roles.isOwner(Roles.effectiveRole(me));
            boolean author = post.getAuthor() != null && post.getAuthor().getId().equals(me.getId());
            if (!owner && !author) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "文章不存在");
            }
        }
        return post;
    }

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

    /**
     * 抹掉 Markdown 记号、截断，和前端 utils/format.js#excerpt 逻辑一致。
     *
     * 换行【保留】：原先连 \n 一起压成空格，作者在正文里分的段到了朋友圈
     * 卡片上全挤成一行，「一句一行」的短文读起来完全变了样。空行（连着的
     * 换行）压成一个换行——摘要就这么几十个字，留空行是浪费。横向空白照旧
     * 压成一个空格。卡片那边限了行数，多出来的仍然会被截住。
     */
    private static String excerpt(String markdown, int maxLen) {
        if (markdown == null) return "";
        String text = markdown
                .replaceAll("(?s)```.*?```", " ")
                .replaceAll("!\\[[^\\]]*\\]\\([^)]*\\)", " ")
                .replaceAll("\\[([^\\]]+)\\]\\([^)]*\\)", "$1")
                .replaceAll("(?m)^#{1,6}\\s+", "")
                .replaceAll("[*_`>~\\-]", "")
                .replaceAll("[^\\S\\n]+", " ")
                .replaceAll("(?:[^\\S\\n]*\\n[^\\S\\n]*)+", "\n")
                .trim();
        return text.length() > maxLen ? text.substring(0, maxLen) + "…" : text;
    }
}
