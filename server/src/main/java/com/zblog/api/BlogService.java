package com.zblog.api;

import com.zblog.api.dto.CommentDto;
import com.zblog.api.dto.LabelDto;
import com.zblog.api.dto.PostDto;
import com.zblog.domain.Post;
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
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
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
    private final UserRepository users;
    private final PostMapper mapper;

    public BlogService(PostRepository posts, LabelRepository labels, MenuRepository menus,
                       CommentRepository comments, UserRepository users, PostMapper mapper) {
        this.posts = posts;
        this.labels = labels;
        this.menus = menus;
        this.comments = comments;
        this.users = users;
        this.mapper = mapper;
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
                                         String q, int page, int perPage,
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

    /** 单篇文章。顺手记一次阅读量 */
    @Transactional
    public Optional<PostDto> getPost(int number) {
        return posts.findByNumber(number).map(post -> {
            post.setViews(post.getViews() + 1);
            return mapper.toPost(post);
        });
    }

    /** 某篇文章下已审核的评论；文章不存在时返回空 Optional（对外 404） */
    public Optional<List<CommentDto>> listComments(int number) {
        return posts.findByNumber(number)
                .map(post -> comments.findByPostIdAndApprovedTrueOrderByCreatedAtAsc(post.getId())
                        .stream().map(mapper::toComment).collect(Collectors.toList()));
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
        return page.getContent().stream().map(mapper::toPost).collect(Collectors.toList());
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
