package com.zblog.api;

import com.zblog.account.AccountService;
import com.zblog.account.Roles;
import com.zblog.api.dto.CommentDto;
import com.zblog.api.dto.LabelDto;
import com.zblog.api.dto.PostDto;
import com.zblog.domain.Post;
import com.zblog.repo.CommentRepository;
import com.zblog.repo.LabelRepository;
import com.zblog.repo.MenuRepository;
import com.zblog.repo.PostLikeRepository;
import com.zblog.repo.PostRepository;
import com.zblog.repo.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 前台读取文章的业务逻辑。
 *
 * 全部方法都带 @Transactional：Post.labels / Post.author 是懒加载的，
 * 必须在事务里映射成 DTO，否则出了 Service 就是 LazyInitializationException。
 */
@Service
@Transactional(readOnly = true)
public class BlogService {

    private final PostRepository posts;
    private final LabelRepository labels;
    private final MenuRepository menus;
    private final CommentRepository comments;
    private final PostLikeRepository likes;
    private final UserRepository users;
    private final PostMapper mapper;
    private final AccountService accounts;

    public BlogService(PostRepository posts, LabelRepository labels, MenuRepository menus,
                       CommentRepository comments, PostLikeRepository likes, UserRepository users,
                       PostMapper mapper, AccountService accounts) {
        this.posts = posts;
        this.labels = labels;
        this.menus = menus;
        this.comments = comments;
        this.likes = likes;
        this.users = users;
        this.mapper = mapper;
        this.accounts = accounts;
    }

    /**
     * 文章列表。
     *
     * 一个方法同时管列表和搜索：它们的差别只有「多一个关键词条件」，
     * 拆成两条路径的话，将来加一个筛选项就要记得两边都改。
     *
     * @param space  看谁的空间（登录名）；空 = 全站
     * @param q      关键词，匹配标题和正文；空 = 不筛
     */
    public PageResult<PostDto> listPosts(String space, String state, String labelsParam, Long menuId,
                                         boolean excludeMoments, String q, int page, int perPage,
                                         String sort, String direction) {
        Specification<Post> spec = inSpace(space);

        // 公开列表只暴露已发布内容。state 入参一律忽略：早先它由调用方决定，
        // 传 state=closed 就能列出草稿、传 state=all 更是连过滤都跳过，等于把
        // 全站所有人未发布的文章开放给匿名访客。草稿只在后台 /api/admin/posts
        // 和作者自己的 /api/me/posts 里可见，那两条各有鉴权，不走这里。
        spec = spec.and(PostSpecs.hasState("open"));
        for (String name : splitLabels(labelsParam)) {
            spec = spec.and(PostSpecs.hasLabel(name));
        }
        Specification<Post> menuSpec = menuSpec(menuId);
        if (menuSpec != null) {
            spec = spec.and(menuSpec);
        }
        if (excludeMoments) {
            spec = spec.and(Specification.not(PostSpecs.inLabelColumn("think")));
        }
        if (StringUtils.hasText(q)) {
            spec = spec.and(PostSpecs.textMatches(q.trim()));
        }

        String field = "updated".equals(sort) ? "updatedAt" : "createdAt";
        Sort.Direction dir = "asc".equalsIgnoreCase(direction) ? Sort.Direction.ASC : Sort.Direction.DESC;
        // 置顶优先，再按时间
        Pageable pageable = PageRequest.of(page - 1, perPage,
                Sort.by(Sort.Order.desc("pinned"), new Sort.Order(dir, field)));

        Page<Post> result = posts.findAll(spec, pageable);
        return new PageResult<>(toPosts(result), result.getTotalElements());
    }

    /**
     * 单篇文章。顺手记一次阅读量。
     *
     * 草稿（state != open）不对外：只有作者本人和站长能读到自己的草稿，
     * 其余人一律当作不存在（空 Optional → 404），免得靠连续编号把未发布
     * 内容一篇篇枚举出来。
     */
    @Transactional
    public Optional<PostDto> getPost(int number) {
        return posts.findByNumber(number)
                .filter(this::visible)
                .map(post -> {
                    post.setViews(post.getViews() + 1);
                    int likeN = (int) likes.countByPostId(post.getId());
                    int commentN = (int) comments.countByPostIdAndApprovedTrue(post.getId());
                    boolean liked = accounts.currentUser()
                            .map(user -> likes.existsByUserIdAndPostId(user.getId(), post.getId()))
                            .orElse(false);
                    return mapper.toPost(post, likeN, commentN, liked);
                });
    }

    /** 某篇文章下已审核的评论；文章不存在或为不可见草稿时返回空 Optional（对外 404） */
    public Optional<List<CommentDto>> listComments(int number) {
        return posts.findByNumber(number)
                .filter(this::visible)
                .map(post -> comments.findByPostIdAndApprovedTrueOrderByCreatedAtAsc(post.getId())
                        .stream().map(mapper::toComment).collect(Collectors.toList()));
    }

    /**
     * 某篇文章的点赞人列表：最近点赞的排前面，只暴露昵称/头像/登录名。
     * 文章不可见时返回空 Optional，让上层照常返回 404，别泄露草稿的存在。
     */
    public Optional<List<com.zblog.api.dto.AuthorDto>> listLikers(int number) {
        return posts.findByNumber(number)
                .filter(this::visible)
                .map(post -> likes.findByPostId(post.getId()).stream()
                        .map(pl -> pl.getUser())
                        .filter(java.util.Objects::nonNull)
                        .map(mapper::toAuthor)
                        .collect(Collectors.toList()));
    }

    /**
     * 这篇文章此刻的访问者能不能看：已发布对所有人可见；草稿只对作者本人
     * 和站长可见。判断当前登录者用 AccountService，未登录时只看得到已发布的。
     */
    private boolean visible(Post post) {
        if ("open".equals(post.getState())) return true;
        return accounts.currentUser().map(u ->
                Roles.isOwner(Roles.effectiveRole(u))
                        || (post.getAuthor() != null
                            && post.getAuthor().getId().equals(u.getId())))
                .orElse(false);
    }

    public List<LabelDto> listLabels() {
        return labels.findAllByOrderByNameAsc().stream()
                .map(mapper::toLabel)
                .collect(Collectors.toList());
    }

    // ── 内部 ────────────────────────────────────────────────

    /**
     * 菜单过滤条件；没传或菜单已被删掉就返回 null（= 不加这一条）。
     *
     * 菜单删掉后返回 null 而不是「查不到任何文章」：前端可能拿着旧的
     * 菜单 id（缓存的页面、收藏的链接），那种情况下退化成不筛选，
     * 比给用户一个空列表更接近他想要的。
     */
    private Specification<Post> menuSpec(Long menuId) {
        if (menuId == null) return null;
        return menus.findById(menuId).map(PostSpecs::inMenu).orElse(null);
    }

    private List<PostDto> toPosts(Page<Post> page) {
        List<Post> content = page.getContent();
        if (content.isEmpty()) return new ArrayList<>();

        // 一页的点赞数、已审评论数各一次批量查，避免逐篇 N 次查库
        List<Long> ids = content.stream().map(Post::getId).collect(Collectors.toList());
        Map<Long, Long> likeCount = new HashMap<>();
        for (Object[] row : likes.countByPostIds(ids)) likeCount.put((Long) row[0], (Long) row[1]);
        Map<Long, Long> commentCount = new HashMap<>();
        for (Object[] row : comments.countByPostIds(ids)) commentCount.put((Long) row[0], (Long) row[1]);
        Set<Long> likedIds = accounts.currentUser()
                .map(user -> new HashSet<>(likes.findLikedPostIds(user.getId(), ids)))
                .orElseGet(HashSet::new);

        return content.stream()
                .map(p -> mapper.toPost(p,
                        likeCount.getOrDefault(p.getId(), 0L).intValue(),
                        commentCount.getOrDefault(p.getId(), 0L).intValue(),
                        likedIds.contains(p.getId())))
                .collect(Collectors.toList());
    }

    /** label=a,b 表示「同时含有 a 和 b」 */
    private static List<String> splitLabels(String labelsParam) {
        if (!StringUtils.hasText(labelsParam)) return Collections.emptyList();

        List<String> names = new ArrayList<String>();
        for (String raw : labelsParam.split(",")) {
            String name = raw.trim();
            if (!name.isEmpty()) names.add(name);
        }
        return names;
    }

    /** 恒真条件，作为 and 链的起点（比 Specification.where(null) 更少版本坑） */
    private static Specification<Post> all() {
        return (root, query, cb) -> cb.conjunction();
    }

    /**
     * 把「谁的空间」翻译成查询条件。
     *
     * 只认注册过的账号（有密码哈希）：评论作者也在 users 表里，但他们没有
     * 自己的空间，拿他们的名字当 space 应该看到全站，而不是一个空列表。
     */
    private Specification<Post> inSpace(String space) {
        if (!StringUtils.hasText(space)) return all();

        return users.findByLogin(space.trim().toLowerCase(Locale.ROOT))
                .filter(u -> StringUtils.hasText(u.getPasswordHash()))
                .<Specification<Post>>map(u -> PostSpecs.byAuthor(u.getLogin()))
                .orElseGet(BlogService::all);
    }
}
