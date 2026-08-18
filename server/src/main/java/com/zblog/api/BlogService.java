package com.zblog.api;

import com.zblog.api.dto.*;
import com.zblog.domain.Post;
import com.zblog.domain.Setting;
import com.zblog.domain.User;
import com.zblog.repo.*;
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
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * 读取侧的业务逻辑。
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
    private final UserRepository users;
    private final SettingRepository settings;
    private final IssueMapper mapper;

    public BlogService(PostRepository posts, LabelRepository labels, MenuRepository menus,
                       CommentRepository comments, UserRepository users,
                       SettingRepository settings, IssueMapper mapper) {
        this.posts = posts;
        this.labels = labels;
        this.menus = menus;
        this.comments = comments;
        this.users = users;
        this.settings = settings;
        this.mapper = mapper;
    }

    /** 不限空间的老签名，留给不关心归属的调用方 */
    public PageResult<IssueDto> listIssues(String state, String labelsParam, Long menuId,
                                           int page, int perPage,
                                           String sort, String direction) {
        return listIssues(null, state, labelsParam, menuId, page, perPage, sort, direction);
    }

    /** GET /repos/:owner/:repo/issues —— space 就是路径里那个 owner 段 */
    public PageResult<IssueDto> listIssues(String space, String state, String labelsParam, Long menuId,
                                           int page, int perPage,
                                           String sort, String direction) {
        Specification<Post> spec = inSpace(space);

        if (state != null && !"all".equals(state)) {
            spec = spec.and(PostSpecs.hasState(state));
        }
        for (String name : splitLabels(labelsParam)) {
            spec = spec.and(PostSpecs.hasLabel(name));
        }
        Specification<Post> menuSpec = menuSpec(menuId);
        if (menuSpec != null) {
            spec = spec.and(menuSpec);
        }

        String field = "updated".equals(sort) ? "updatedAt" : "createdAt";
        Sort.Direction dir = "asc".equalsIgnoreCase(direction) ? Sort.Direction.ASC : Sort.Direction.DESC;
        // 置顶优先，再按时间。GitHub 没这功能，属于 v2 白赚的
        Pageable pageable = PageRequest.of(page - 1, perPage,
                Sort.by(Sort.Order.desc("pinned"), new Sort.Order(dir, field)));

        Page<Post> result = posts.findAll(spec, pageable);
        return new PageResult<>(toIssues(result), result.getTotalElements());
    }

    /** GET /repos/:owner/:repo/issues/:number */
    @Transactional
    public Optional<IssueDto> getIssue(int number) {
        return posts.findByNumber(number).map(post -> {
            // 顺手记一次阅读量（Issues 时代做不到的事）
            post.setViews(post.getViews() + 1);
            return mapper.toIssue(post);
        });
    }

    /** GET /repos/:owner/:repo/issues/:number/comments */
    public Optional<List<CommentDto>> listComments(int number) {
        return posts.findByNumber(number)
                .map(post -> comments.findByPostIdAndApprovedTrueOrderByCreatedAtAsc(post.getId())
                        .stream().map(mapper::toComment).collect(Collectors.toList()));
    }

    /** GET /repos/:owner/:repo/labels */
    public List<LabelDto> listLabels() {
        return labels.findAllByOrderByNameAsc().stream()
                .map(mapper::toLabel)
                .collect(Collectors.toList());
    }

    /** GET /repos/:owner/:repo */
    public RepoDto getRepo(String owner, String repo) {
        Map<String, String> map = new HashMap<>();
        for (Setting s : settings.findAll()) {
            map.put(s.getKey(), s.getValue());
        }
        return mapper.toRepo(owner, repo, map);
    }

    /** GET /users/:login */
    public Optional<UserDto> getUser(String login) {
        Optional<User> found = users.findByLogin(login);
        // 迁移时 owner 的 login 可能和 config.js 里的 owner 不一致，兜底取站长
        if (!found.isPresent()) {
            found = users.findFirstByOwnerTrue();
        }
        return found.map(mapper::toUser);
    }

    /** 不限空间的老签名 */
    public PageResult<IssueDto> search(String q, int page, int perPage) {
        return search(null, q, page, perPage);
    }

    /** GET /search/issues —— space 语义同 listIssues */
    public PageResult<IssueDto> search(String space, String q, int page, int perPage) {
        SearchQuery parsed = SearchQuery.parse(q);

        // 搜索的 URL 上没有 owner 段，空间只能从查询串里的 repo: 限定符拿
        Specification<Post> spec = inSpace(
                StringUtils.hasText(space) ? space : parsed.getRepoOwner());
        if (parsed.getState() != null) {
            spec = spec.and(PostSpecs.hasState(parsed.getState()));
        }
        for (String name : parsed.getLabels()) {
            spec = spec.and(PostSpecs.hasLabel(name));
        }
        Specification<Post> menuSpec = menuSpec(parsed.getMenuId());
        if (menuSpec != null) {
            spec = spec.and(menuSpec);
        }
        if (StringUtils.hasText(parsed.getText())) {
            spec = spec.and(PostSpecs.textMatches(parsed.getText()));
        }

        Pageable pageable = PageRequest.of(page - 1, perPage, Sort.by(Sort.Direction.DESC, "createdAt"));
        Page<Post> result = posts.findAll(spec, pageable);

        return new PageResult<>(toIssues(result), result.getTotalElements());
    }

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

    private List<IssueDto> toIssues(Page<Post> page) {
        return page.getContent().stream().map(mapper::toIssue).collect(Collectors.toList());
    }

    /** labels=a,b 表示「同时含有 a 和 b」，与 GitHub 语义一致 */
    private static List<String> splitLabels(String labelsParam) {
        if (!StringUtils.hasText(labelsParam)) return Collections.emptyList();

        List<String> names = new ArrayList<>();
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
     * space 是 /repos/:owner/:repo/ 里那个 owner 段。门户化之前它完全被忽略，
     * 现在解析得到账号就按作者过滤，解析不到就退回不限 —— 老前端发的是
     * config.js 里那个 GitHub 用户名，未必对应站内账号，一刀切过滤会让
     * 升级后的首页变空白。
     *
     * 只认注册过的账号（有密码哈希）：评论作者也在 users 表里，但他们没有
     * 自己的空间，拿他们的名字当 space 应该看到全站，而不是一个空列表。
     */
    private Specification<Post> inSpace(String space) {
        if (!StringUtils.hasText(space)) return all();

        return users.findByLogin(space.trim().toLowerCase(java.util.Locale.ROOT))
                .filter(u -> StringUtils.hasText(u.getPasswordHash()))
                .<Specification<Post>>map(u -> PostSpecs.byAuthor(u.getLogin()))
                .orElseGet(BlogService::all);
    }
}
