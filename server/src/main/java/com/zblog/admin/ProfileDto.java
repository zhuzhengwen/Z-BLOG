package com.zblog.admin;

import com.zblog.domain.User;
import lombok.AllArgsConstructor;
import lombok.Getter;

import java.util.ArrayList;
import java.util.List;

/**
 * 个人信息（站长与注册用户共用）。
 *
 * 刻意不含 passwordHash —— 那是这张表上唯一的秘密，DTO 里没有它就永远漏不出去。
 *
 * school/company/jobTitle/hobbies/photos 是让「关于我」更丰富的几项：注册用户
 * 空间的关于页直接读这些字段渲染，不再借用站长那张搭建页。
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

    private final String school;
    private final String company;
    private final String jobTitle;
    /** 爱好，逗号分隔，前端渲染成标签 */
    private final String hobbies;
    /** 个人照片 URL 列表（存库是换行分隔，这里拆成数组给前端） */
    private final List<String> photos;

    /** 是不是站长本人：前台据此决定「关于我」走搭建页还是资料卡 */
    private final boolean owner;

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
                u.getCoverUrl() == null ? "" : u.getCoverUrl(),
                u.getSchool() == null ? "" : u.getSchool(),
                u.getCompany() == null ? "" : u.getCompany(),
                u.getJobTitle() == null ? "" : u.getJobTitle(),
                u.getHobbies() == null ? "" : u.getHobbies(),
                splitPhotos(u.getPhotos()),
                Boolean.TRUE.equals(u.getOwner()));
    }

    /** 换行分隔的照片文本 → URL 列表，去掉空行 */
    private static List<String> splitPhotos(String raw) {
        List<String> out = new ArrayList<>();
        if (raw == null || raw.isEmpty()) return out;
        for (String line : raw.split("\n")) {
            String u = line.trim();
            if (!u.isEmpty()) out.add(u);
        }
        return out;
    }
}
