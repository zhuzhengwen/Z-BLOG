package com.zblog.admin;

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

    public AdminService(PostRepository posts, LabelRepository labels, MenuRepository menus,
                        CommentRepository comments, UserRepository users) {
        this.posts = posts;
        this.labels = labels;
        this.menus = menus;
        this.comments = comments;
        this.users = users;
    }

    /**
     * 后台列表：包含草稿，可按标题/正文过滤。
     *
     * state 传 "open"/"closed" 时只返回对应状态（手机 App 的"已发布/草稿"分页要用）；
     * 传空表示不限，网页后台就是这么调的。
     */
    public PageResult<AdminPostDto> list(String q, String state, int page, int perPage) {
        Specification<Post> spec = (root, query, cb) -> cb.conjunction();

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

    private User currentAuthor() {
        return users.findFirstByOwnerTrue()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                        "找不到站长账号，请先跑 --migrate 或 --set-password"));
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
