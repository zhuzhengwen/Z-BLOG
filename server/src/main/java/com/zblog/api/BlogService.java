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
    private final CommentRepository comments;
    private final UserRepository users;
    private final SettingRepository settings;
    private final IssueMapper mapper;

    public BlogService(PostRepository posts, LabelRepository labels, CommentRepository comments,
                       UserRepository users, SettingRepository settings, IssueMapper mapper) {
        this.posts = posts;
        this.labels = labels;
        this.comments = comments;
        this.users = users;
        this.settings = settings;
        this.mapper = mapper;
    }

    /** GET /repos/:owner/:repo/issues */
    public PageResult<IssueDto> listIssues(String state, String labelsParam, int page, int perPage,
                                           String sort, String direction) {
        Specification<Post> spec = all();

        if (state != null && !"all".equals(state)) {
            spec = spec.and(PostSpecs.hasState(state));
        }
        for (String name : splitLabels(labelsParam)) {
            spec = spec.and(PostSpecs.hasLabel(name));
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

    /** GET /search/issues */
    public PageResult<IssueDto> search(String q, int page, int perPage) {
        SearchQuery parsed = SearchQuery.parse(q);

        Specification<Post> spec = all();
        if (parsed.getState() != null) {
            spec = spec.and(PostSpecs.hasState(parsed.getState()));
        }
        for (String name : parsed.getLabels()) {
            spec = spec.and(PostSpecs.hasLabel(name));
        }
        if (StringUtils.hasText(parsed.getText())) {
            spec = spec.and(PostSpecs.textMatches(parsed.getText()));
        }

        Pageable pageable = PageRequest.of(page - 1, perPage, Sort.by(Sort.Direction.DESC, "createdAt"));
        Page<Post> result = posts.findAll(spec, pageable);

        return new PageResult<>(toIssues(result), result.getTotalElements());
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
}
