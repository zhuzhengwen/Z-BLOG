package com.zblog.admin;

import com.zblog.account.AccountDto;
import com.zblog.account.AccountService;
import com.zblog.account.Roles;
import com.zblog.api.PageResult;
import com.zblog.domain.User;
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
import java.util.List;
import java.util.stream.Collectors;

/**
 * 站长对注册用户的审核。
 *
 * 注册走的是 AccountService，落库即 pending；能不能登录由 SecurityConfig 的
 * UserDetailsService 按 status 判定。这里只负责把 status 改过去。
 */
@Service
@Transactional(readOnly = true)
public class UserAdminService {

    private final UserRepository users;
    private final AccountService accounts;

    public UserAdminService(UserRepository users, AccountService accounts) {
        this.users = users;
        this.accounts = accounts;
    }

    /**
     * 站长手动新建一个账号。
     *
     * 校验和落库全走 AccountService.createUser，和自助注册同一份规则；
     * 区别只有两点：不受「开放注册」开关约束，且默认 active —— 站长亲手建的号
     * 该拿来就能用，没有再让他自己审一遍的道理。要建成待审的也行，传 pending。
     */
    @Transactional
    public AdminUserDto create(String login, String password, String name, String status) {
        AccountDto dto = accounts.createUser(login, password, name,
                Roles.PENDING.equals(status) ? Roles.PENDING : Roles.ACTIVE);
        // createUser 返回的是前台用的精简 DTO；后台列表要的是带时间的 AdminUserDto，
        // 按 login 取回刚存的行再转一次
        return users.findByLogin(dto.getLogin())
                .map(AdminUserDto::of)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "新建后读取失败"));
    }

    /**
     * 后台「用户」页的列表，带分页与筛选。
     *
     * 只列设过密码的账号 —— 评论作者也在 users 表里，但他们从没注册过、
     * 也登不了录，混进来只会让待审列表里全是历史噪音。
     *
     * @param q       关键词，模糊匹配用户名或昵称，空表示不限
     * @param status  按状态筛选（active/pending/rejected），空表示不限
     */
    public PageResult<AdminUserDto> list(String q, String status, int page, int perPage) {
        Specification<User> spec = (root, query, cb) ->
                cb.isNotNull(root.get("passwordHash"));

        if (StringUtils.hasText(q)) {
            final String pattern = "%" + q.toLowerCase() + "%";
            spec = spec.and((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("login")), pattern),
                    cb.like(cb.lower(root.get("name")), pattern)));
        }

        if (StringUtils.hasText(status)) {
            final String wanted = status;
            spec = spec.and((root, query, cb) -> cb.equal(root.get("status"), wanted));
        }

        Pageable pageable = PageRequest.of(Math.max(0, page - 1), Math.min(100, Math.max(1, perPage)),
                Sort.by(Sort.Order.desc("createdAt")));

        Page<User> result = users.findAll(spec, pageable);
        List<AdminUserDto> items = result.getContent().stream()
                .map(AdminUserDto::of)
                .collect(Collectors.toList());

        return new PageResult<>(items, result.getTotalElements());
    }

    /** 待审数量，后台 tab 上挂个小红点用 */
    public long pendingCount() {
        return users.countByStatus(Roles.PENDING);
    }

    @Transactional
    public AdminUserDto approve(Long id) {
        return setStatus(id, Roles.ACTIVE);
    }

    /**
     * 驳回一个待审账号，也用来停用一个已经批准过的账号 —— 前台那两个按钮
     * （「驳回」「停用」）打的是同一个端点。
     *
     * 停用复用 rejected 而不是再加一个 'disabled'：对登录逻辑来说两者完全
     * 一样，多一个状态就要多一处判断，而站长真正关心的只是「能不能进来」。
     *
     * 状态一改立刻生效，包括对方已经开着的标签页和手机 App 上的令牌 ——
     * 那一步在 AccountStatusFilter 里，每个请求复查一次。
     */
    @Transactional
    public AdminUserDto reject(Long id) {
        return setStatus(id, Roles.REJECTED);
    }

    private AdminUserDto setStatus(Long id, String status) {
        User user = users.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "用户不存在"));

        if (Roles.isOwner(Roles.effectiveRole(user))) {
            // 站长把自己驳回就再也进不来了，这个操作没有撤销路径
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "站长账号不能审核或停用");
        }

        user.setStatus(status);
        user.setReviewedAt(Instant.now());
        return AdminUserDto.of(users.save(user));
    }
}
