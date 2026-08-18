package com.zblog.admin;

import com.zblog.account.AccountService;
import com.zblog.api.PageResult;
import com.zblog.domain.Label;
import com.zblog.domain.Menu;
import com.zblog.domain.Post;
import com.zblog.domain.User;
import com.zblog.repo.CommentRepository;
import com.zblog.repo.LabelRepository;
import com.zblog.repo.MenuRepository;
import com.zblog.repo.PostRepository;
import com.zblog.repo.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@Transactional(readOnly = true)
public class AdminService {

    /**
     * 后台新建文章的起始编号。
     *
     * 从 10000 开始是为了给 GitHub issue 号留出空间 —— 否则将来仓库里新开
     * 一个 issue 再跑 --migrate，编号就可能和后台创建的文章撞车。
     */
    private static final int LOCAL_NUMBER_BASE = 10000;

    private final PostRepository posts;
    private final LabelRepository labels;
    private final MenuRepository menus;
    private final CommentRepository comments;
    private final UserRepository users;
    private final AccountService accounts;

    public AdminService(PostRepository posts, LabelRepository labels, MenuRepository menus,
                        CommentRepository comments, UserRepository users, AccountService accounts) {
        this.posts = posts;
        this.labels = labels;
        this.menus = menus;
        this.comments = comments;
        this.users = users;
        this.accounts = accounts;
    }

    /**
     * 只看某个人的文章。
     *
     * 站长走 /api/admin/posts 看全站（他要能改所有人的内容），
     * 注册用户走 /api/me/posts，MeController 会把自己的 login 传进来。
     * scope 传 null 就是不限，等价于门户化之前的行为。
     */
    public PageResult<AdminPostDto> listOwnedBy(String authorLogin, String q, String state,
                                                int page, int perPage) {
        return list(q, state, page, perPage, authorLogin);
    }

    /**
     * 后台列表：包含草稿，可按标题/正文过滤。
     *
     * state 传 "open"/"closed" 时只返回对应状态（手机 App 的"已发布/草稿"分页要用）；
     * 传空表示不限，网页后台就是这么调的。
     */
    public PageResult<AdminPostDto> list(String q, String state, int page, int perPage) {
        return list(q, state, page, perPage, null);
    }

    private PageResult<AdminPostDto> list(String q, String state, int page, int perPage,
                                          String authorLogin) {
        Specification<Post> spec = (root, query, cb) -> cb.conjunction();

        if (StringUtils.hasText(authorLogin)) {
            final String login = authorLogin;
            spec = spec.and((root, query, cb) ->
                    cb.equal(root.<User>get("author").get("login"), login));
        }

        if (StringUtils.hasText(q)) {
            final String pattern = "%" + q.toLowerCase() + "%";
            spec = spec.and((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("title")), pattern),
                    cb.like(cb.lower(root.get("body")), pattern)));
        }

        if ("open".equals(state) || "closed".equals(state)) {
            final String wanted = state;
            spec = spec.and((root, query, cb) -> cb.equal(root.get("state"), wanted));
        }

        Pageable pageable = PageRequest.of(Math.max(0, page - 1), Math.min(100, Math.max(1, perPage)),
                Sort.by(Sort.Order.desc("pinned"), Sort.Order.desc("createdAt")));

        Page<Post> result = posts.findAll(spec, pageable);
        List<AdminPostDto> items = result.getContent().stream()
                .map(AdminService::toDto)
                .collect(Collectors.toList());

        return new PageResult<>(items, result.getTotalElements());
    }

    public AdminPostDto get(int number) {
        return toDto(mustFind(number));
    }

    @Transactional
    public AdminPostDto create(AdminPostRequest req) {
        validate(req);

        Post post = new Post();
        post.setNumber(nextNumber());
        post.setAuthor(currentAuthor());
        post.setCreatedAt(Instant.now());
        apply(post, req);

        return toDto(posts.save(post));
    }

    @Transactional
    public AdminPostDto update(int number, AdminPostRequest req) {
        validate(req);

        Post post = mustFind(number);
        apply(post, req);

        return toDto(posts.save(post));
    }

    @Transactional
    public void delete(int number) {
        Post post = mustFind(number);
        // 评论有外键指向文章，先清掉
        comments.deleteByPostId(post.getId());
        posts.delete(post);
    }

    public List<String> allLabelNames() {
        return labels.findAllByOrderByNameAsc().stream()
                .map(Label::getName)
                .collect(Collectors.toList());
    }

    // ── 内部 ────────────────────────────────────────────────

    private void apply(Post post, AdminPostRequest req) {
        post.setTitle(req.getTitle().trim());
        post.setBody(req.getBody() == null ? "" : req.getBody());
        post.setState("closed".equals(req.getState()) ? "closed" : "open");
        post.setPinned(Boolean.TRUE.equals(req.getPinned()));
        post.setUpdatedAt(Instant.now());

        // 一经后台编辑就转为 local，之后 --migrate 不再覆盖它。
        // 没有这一步，重跑迁移会把你在后台的修改全部冲掉。
        post.setSource("local");

        Set<Label> attached = new LinkedHashSet<>();
        for (String raw : req.getLabels()) {
            String name = raw == null ? "" : raw.trim();
            if (!StringUtils.hasText(name)) continue;

            Label label = labels.findByName(name).orElseGet(() -> {
                Label created = new Label();
                created.setName(name);
                return labels.save(created);
            });
            attached.add(label);
        }
        post.setLabels(attached);

        // 菜单不像标签那样「填了就建」：菜单是站长在菜单管理里排好的，
        // 这里只认已存在的 id，传来不存在的就当没传（可能是刚被删掉的菜单）。
        Set<Menu> attachedMenus = new LinkedHashSet<>();
        for (Long id : req.getMenus()) {
            if (id == null) continue;
            menus.findById(id).ifPresent(attachedMenus::add);
        }
        post.setMenus(attachedMenus);
    }

    private void validate(AdminPostRequest req) {
        if (req == null || !StringUtils.hasText(req.getTitle())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "标题不能为空");
        }
        if (req.getTitle().length() > 512) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "标题过长");
        }
        if (req.getLabels() == null) {
            req.setLabels(new ArrayList<>());
        }
        if (req.getMenus() == null) {
            req.setMenus(new ArrayList<>());
        }
    }

    private Post mustFind(int number) {
        return posts.findByNumber(number)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "文章不存在"));
    }

    private int nextNumber() {
        int max = posts.findTopByOrderByNumberDesc()
                .map(Post::getNumber)
                .orElse(0);
        return Math.max(LOCAL_NUMBER_BASE, max + 1);
    }

    /**
     * 新文章记在谁名下。
     *
     * 门户化之前这里写死站长 —— 那会儿也只有站长能登录。现在记的是当前登录者，
     * 注册用户在自己空间里发的文章因此归自己。取不到登录者时（理论上不会发生，
     * 这些接口都要求认证）退回站长，至少不会因为作者为空而 500。
     */
    private User currentAuthor() {
        return accounts.currentUser()
                .orElseGet(() -> users.findFirstByOwnerTrue()
                        .orElseThrow(() -> new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                                "找不到站长账号，请先跑 --migrate 或 --set-password")));
    }

    /**
     * 取一篇文章并确认它属于指定作者。
     *
     * 找不到和不属于你，都回 404 而不是 403：403 等于告诉对方
     * 「这个编号确实有文章，只是不是你的」，白送一个可以遍历的存在性探针。
     */
    private Post mustOwn(int number, String authorLogin) {
        Post post = mustFind(number);
        if (post.getAuthor() == null || !post.getAuthor().getLogin().equals(authorLogin)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "文章不存在");
        }
        return post;
    }

    // ── 用户在自己空间里的读写，供 MeController 调用 ────────

    public AdminPostDto getOwned(int number, String authorLogin) {
        return toDto(mustOwn(number, authorLogin));
    }

    @Transactional
    public AdminPostDto updateOwned(int number, AdminPostRequest req, String authorLogin) {
        validate(req);
        Post post = mustOwn(number, authorLogin);
        apply(post, req);
        return toDto(posts.save(post));
    }

    @Transactional
    public void deleteOwned(int number, String authorLogin) {
        Post post = mustOwn(number, authorLogin);
        comments.deleteByPostId(post.getId());
        posts.delete(post);
    }

    private static AdminPostDto toDto(Post post) {
        List<String> labelNames = post.getLabels().stream()
                .map(Label::getName)
                .sorted(Comparator.naturalOrder())
                .collect(Collectors.toList());

        // 菜单按站长排好的顺序给，和导航上看到的一致
        List<Menu> sortedMenus = post.getMenus().stream()
                .sorted(Comparator.comparing(
                        m -> m.getSortOrder() == null ? 0 : m.getSortOrder()))
                .collect(Collectors.toList());

        return new AdminPostDto(
                post.getNumber(),
                post.getTitle(),
                post.getBody() == null ? "" : post.getBody(),
                post.getState(),
                post.getSource(),
                Boolean.TRUE.equals(post.getPinned()),
                post.getViews() == null ? 0 : post.getViews(),
                post.getCommentsCount() == null ? 0 : post.getCommentsCount(),
                labelNames,
                sortedMenus.stream().map(Menu::getId).collect(Collectors.toList()),
                sortedMenus.stream().map(Menu::getTitle).collect(Collectors.toList()),
                post.getCreatedAt().toString(),
                post.getUpdatedAt().toString());
    }
}
