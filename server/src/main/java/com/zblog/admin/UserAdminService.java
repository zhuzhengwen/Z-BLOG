package com.zblog.admin;

import com.zblog.account.Roles;
import com.zblog.domain.User;
import com.zblog.repo.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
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

    public UserAdminService(UserRepository users) {
        this.users = users;
    }

    /**
     * 后台「用户」页的列表。
     *
     * 只列设过密码的账号 —— 评论作者也在 users 表里，但他们从没注册过、
     * 也登不了录，混进来只会让待审列表里全是历史噪音。
     */
    public List<AdminUserDto> list() {
        return users.findByPasswordHashIsNotNullOrderByCreatedAtDesc().stream()
                .map(AdminUserDto::of)
                .collect(Collectors.toList());
    }

    /** 待审数量，后台 tab 上挂个小红点用 */
    public long pendingCount() {
        return users.countByStatus(Roles.PENDING);
    }

    @Transactional
    public AdminUserDto approve(Long id) {
        return setStatus(id, Roles.ACTIVE);
    }

    @Transactional
    public AdminUserDto reject(Long id) {
        return setStatus(id, Roles.REJECTED);
    }

    /**
     * 停用一个已经批准过的账号。
     *
     * 复用 rejected 而不是再加一个 'disabled'：对登录逻辑来说两者完全一样，
     * 多一个状态就要多一处判断，而站长真正关心的只是「能不能进来」。
     */
    @Transactional
    public AdminUserDto disable(Long id) {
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
