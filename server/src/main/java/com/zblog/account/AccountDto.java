package com.zblog.account;

import com.zblog.domain.User;
import lombok.AllArgsConstructor;
import lombok.Getter;

/**
 * 当前登录者的对外形状。
 *
 * 刻意不含 passwordHash、email 之类，因为 /api/auth/me 是前台门户在调，
 * 返回值会直接落进浏览器。站长审核用的更详细形状见 AdminUserDto。
 */
@Getter
@AllArgsConstructor
public class AccountDto {

    private final Long id;
    private final String login;
    private final String name;
    private final String avatarUrl;
    private final String bio;
    private final String role;
    private final String status;
    /** 便于前端直接 if (me.owner) 判断，省得比字符串 */
    private final boolean owner;

    public static AccountDto of(User u) {
        return new AccountDto(
                u.getId(),
                u.getLogin(),
                u.getName() == null ? u.getLogin() : u.getName(),
                u.getAvatarUrl() == null ? "" : u.getAvatarUrl(),
                u.getBio() == null ? "" : u.getBio(),
                Roles.effectiveRole(u),
                u.getStatus(),
                Roles.isOwner(Roles.effectiveRole(u)));
    }
}
