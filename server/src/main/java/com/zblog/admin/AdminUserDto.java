package com.zblog.admin;

import com.zblog.domain.User;
import lombok.AllArgsConstructor;
import lombok.Getter;

/**
 * 站长审核界面看到的用户形状。
 *
 * 比前台的 AccountDto 多了注册时间和审核时间 —— 站长要靠这两个判断
 * 「这是不是一小时内批量注册的机器人」。密码哈希当然不在里面。
 */
@Getter
@AllArgsConstructor
public class AdminUserDto {

    private final Long id;
    private final String login;
    private final String name;
    private final String avatarUrl;
    private final String role;
    private final String status;
    private final String createdAt;
    private final String reviewedAt;

    public static AdminUserDto of(User u) {
        return new AdminUserDto(
                u.getId(),
                u.getLogin(),
                u.getName() == null ? u.getLogin() : u.getName(),
                u.getAvatarUrl() == null ? "" : u.getAvatarUrl(),
                u.getRole(),
                u.getStatus(),
                u.getCreatedAt() == null ? null : u.getCreatedAt().toString(),
                u.getReviewedAt() == null ? null : u.getReviewedAt().toString());
    }
}
