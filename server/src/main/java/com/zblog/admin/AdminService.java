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
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@Transactional(readOnly = true)
public class AdminService {

    /**
     * 后台新建文章的起始编号。
     *
     * 早年从 10000 起是为了避开导进来的 issue 号。导入这条路已经没有了，
     * 但这个基数不能改小 —— 它是链接的一部分（#/post/12345），
     * 换个起点会让新旧文章的编号区间重叠。
     */
    private static final int LOCAL_NUMBER_BASE = 10000;

    /**
     * 撞号后重试几次。
     *
     * nextNumber 是「读最大值 + 1」，两个人同时点新建就会算出同一个号，
     * 而 Post.number 上有唯一约束 —— 慢的那个会以 500 收场，稿子还在
     * 编辑器里但用户不知道该不该再点一次。站长一个人用时碰不到，
     * 门户开放注册之后就不再是零概率了。
     *
     * 重试必须在【事务之外】发起：撞约束的那个事务已经被标记回滚，
     * 在里面再存一次只会撞上 rollback-only。所以 create 本身不带
     * @Transactional，靠 self 走一遍代理去开新事务。
     */
    private static final int NUMBER_RETRIES = 4;

    private final PostRepository posts;
    private final LabelRepository labels;
    private final MenuRepository menus;
    private final CommentRepository comments;
    private final UserRepository users;
    private final AccountService accounts;
    private final PhotoService photos;
    /** 自己的代理，用来让重试的每一次都跑在独立事务里 */
    private final ObjectProvider<AdminService> self;

    public AdminService(PostRepository posts, LabelRepository labels, MenuRepository menus,
                        CommentRepository comments, UserRepository users, AccountService accounts,
                        PhotoService photos, ObjectProvider<AdminService> self) {
        this.posts = posts;
        this.labels = labels;
        this.menus = menus;
        this.comments = comments;
        this.users = users;
        this.accounts = accounts;
        this.photos = photos;
        this.self = self;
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

    /**
     * NOT_SUPPORTED 不能省。
     *
     * 这个类头上有 @Transactional(readOnly = true)，所以【光是不写方法级注解】
     * 并不能让它跑在事务外 —— 类级那个照样罩着，于是重试壳自己就在一个只读
     * 事务里，底下的 createOnce 以 REQUIRED 加入它、连带继承 readOnly，
     * INSERT 直接被 PostgreSQL 拒掉。
     */
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public AdminPostDto create(AdminPostRequest req) {
        return createWithRetry(req, true);
    }

    /** 注册用户在自己空间里新建：站点级的字段（置顶）不归他管，见 apply */
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public AdminPostDto createOwned(AdminPostRequest req) {
        return createWithRetry(req, false);
    }

    /** 撞号就重算一个再来，理由见 NUMBER_RETRIES */
    private AdminPostDto createWithRetry(AdminPostRequest req, boolean privileged) {
        for (int attempt = 0; ; attempt++) {
            try {
                return self.getObject().createOnce(req, privileged);
            } catch (DataIntegrityViolationException e) {
                if (attempt >= NUMBER_RETRIES) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT,
                            "文章编号连续被占用，请再保存一次", e);
                }
            }
        }
    }

    /**
     * 单独一次尝试。public 且带 @Transactional 是为了走得通 Spring 的代理。
     *
     * REQUIRES_NEW 而不是默认的 REQUIRED：REQUIRED 会【加入】调用方已有的事务，
     * 并且沿用那个事务的 readOnly —— 方法上写 @Transactional 也救不回来。
     * 这里每次尝试都要一个全新的可写事务，撞号回滚也只回滚这一次。
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public AdminPostDto createOnce(AdminPostRequest req, boolean privileged) {
        validate(req);

        Post post = new Post();
        post.setNumber(nextNumber());
        post.setAuthor(currentAuthor());
        post.setCreatedAt(Instant.now());
        apply(post, req, privileged);

        // 立刻 flush，让撞号在【这里】就以 DataIntegrityViolationException 抛出来，
        // 而不是拖到事务提交时 —— 那时候已经出了 catch 的范围，重试接不住
        Post saved = posts.saveAndFlush(post);
        syncPhotosWithSwitch(saved, privileged);
        return toDto(saved);
    }

    @Transactional
    public AdminPostDto update(int number, AdminPostRequest req) {
        validate(req);

        Post post = mustFind(number);
        apply(post, req, true);

        Post saved = posts.save(post);
        syncPhotosWithSwitch(saved, true);
        return toDto(saved);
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

    /** 某人用过的标签名，注册用户在编辑器里只挑自己用过的 */
    public List<String> labelNamesUsedBy(String login) {
        return posts.findLabelNamesByAuthorLogin(login);
    }

    // ── 内部 ────────────────────────────────────────────────

    /**
     * 把请求体写进实体。
     *
     * privileged = 站长。只有 pinned 这一个字段【只有站长说了算】——它的
     * 作用域超出了作者自己的空间：
     *
     *   pinned  前台列表是全站按 pinned 排的（见 BlogService），任何注册用户
     *           勾一下就能把自己那篇顶到站点首页第一条。
     *
     * 非站长因此走降级路径：置顶保持原样（改不了，也不会把站长设的置顶弄掉）。
     * 标签不再受此限制——全站共用词表，任何作者都能「填了就建」（见下）。
     *
     * 菜单不在此列 —— 后台的菜单选择器是刻意对注册用户开放的
     * （见 admin.js#loadMenuPicks），把文章归到某个栏目属于正常投稿。
     */
    private void apply(Post post, AdminPostRequest req, boolean privileged) {
        post.setTitle(req.getTitle().trim());
        post.setBody(req.getBody() == null ? "" : req.getBody());
        post.setState("closed".equals(req.getState()) ? "closed" : "open");
        if (privileged) {
            post.setPinned(Boolean.TRUE.equals(req.getPinned()));
        }
        post.setSyncPhotos(!Boolean.FALSE.equals(req.getSyncPhotos()));
        post.setUpdatedAt(Instant.now());


        Set<Label> attached = new LinkedHashSet<>();
        for (String raw : req.getLabels()) {
            String name = raw == null ? "" : raw.trim();
            if (!StringUtils.hasText(name)) continue;

            Optional<Label> existing = labels.findByName(name);
            if (existing.isPresent()) {
                attached.add(existing.get());
            } else {
                // 标签是全站共用的词表，「填了就建」对所有作者开放：
                // 注册用户也能给自己的文章创建新标签（撞名由唯一约束兜底，
                // createOwned 的重试会在下一轮把已存在的那条挂上）。
                // 归属人记成这篇文章的作者——之后他能在「标签管理」里改自己建的这个标签。
                Label created = new Label();
                created.setName(name);
                created.setOwner(post.getAuthor());
                attached.add(labels.save(created));
            }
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

    /**
     * 文章保存后，按「图片同步到相册」开关的当前状态把相册记录对齐：
     * 关掉的清掉（cleanupArticlePhotos），开着的补上（backfillArticlePhotos）。
     *
     * 开关的语义是「这篇文章的图片出现/不出现在相册里」，而相册有两条来源：
     * 前台从正文实时提取的那一路，和编辑器上传时落库的 photos 记录。只管一边
     * 都等于开关没拨动 —— 关掉图还在墙上，或者打开了图片管理里找不到它。
     */
    private void syncPhotosWithSwitch(Post saved, boolean privileged) {
        if (Boolean.FALSE.equals(saved.getSyncPhotos())) {
            photos.cleanupArticlePhotos(saved.getBody(), saved.getId(), saved.getAuthor(), privileged);
        } else {
            photos.backfillArticlePhotos(saved.getBody(), saved.getAuthor(), privileged);
        }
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
        apply(post, req, false);
        Post saved = posts.save(post);
        syncPhotosWithSwitch(saved, false);
        return toDto(saved);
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

        // 作者可能被注销 —— author 为空时列表仍要出得来，标个「已注销」占位
        com.zblog.domain.User author = post.getAuthor();
        String authorLogin = author == null ? "" : author.getLogin();
        String authorName = author == null
                ? "已注销"
                : (author.getName() != null && !author.getName().isEmpty() ? author.getName() : author.getLogin());
        String authorAvatarUrl = author == null || author.getAvatarUrl() == null ? "" : author.getAvatarUrl();

        return new AdminPostDto(
                post.getNumber(),
                post.getTitle(),
                post.getBody() == null ? "" : post.getBody(),
                post.getState(),
                Boolean.TRUE.equals(post.getPinned()),
                !Boolean.FALSE.equals(post.getSyncPhotos()),
                post.getViews() == null ? 0 : post.getViews(),
                post.getCommentsCount() == null ? 0 : post.getCommentsCount(),
                labelNames,
                sortedMenus.stream().map(Menu::getId).collect(Collectors.toList()),
                sortedMenus.stream().map(Menu::getTitle).collect(Collectors.toList()),
                authorName,
                authorLogin,
                authorAvatarUrl,
                post.getCreatedAt().toString(),
                post.getUpdatedAt().toString());
    }
}
