package com.zblog.admin;

import com.zblog.domain.User;
import lombok.AllArgsConstructor;
import lombok.Getter;

/**
 * 站长个人信息。
 *
 * 刻意不含 passwordHash —— 那是这张表上唯一的秘密，DTO 里没有它就永远漏不出去。
 */
@Getter
@AllArgsConstructor
public class ProfileDto {
    private final String login;
    private final String name;
    private final String avatarUrl;
    private final String bio;
    private final String location;
    private final String blog;
    private final String htmlUrl;
    private final int followers;
    private final int publicRepos;

    /** 注册时间，门户侧栏那句「YYYY 年 M 月加入」用它。ISO 串，时区换算交给前端 */
    private final String createdAt;

    /** 朋友圈顶部的背景墙。空串就让前端画一张渐变兜底 */
    private final String coverUrl;

    public static ProfileDto of(User u) {
        return new ProfileDto(
                u.getLogin(),
                u.getName() == null ? "" : u.getName(),
                u.getAvatarUrl() == null ? "" : u.getAvatarUrl(),
                u.getBio() == null ? "" : u.getBio(),
                u.getLocation() == null ? "" : u.getLocation(),
                u.getBlog() == null ? "" : u.getBlog(),
                u.getHtmlUrl() == null ? "" : u.getHtmlUrl(),
                u.getFollowers() == null ? 0 : u.getFollowers(),
                u.getPublicRepos() == null ? 0 : u.getPublicRepos(),
                u.getCreatedAt() == null ? "" : u.getCreatedAt().toString(),
                u.getCoverUrl() == null ? "" : u.getCoverUrl());
    }
}
