package com.zblog.admin;

import lombok.Getter;
import lombok.Setter;

import java.util.List;

/**
 * 编辑个人信息的请求体。
 *
 * login 不在里面：它是登录账号，改了就要连带处理 session、app_tokens、
 * 文章作者展示，风险远大于收益。要换账号名走 --set-password 那条路。
 */
@Getter
@Setter
public class ProfileRequest {

    private String name;
    private String avatarUrl;
    private String bio;
    private String location;
    private String blog;
    private String htmlUrl;
    private Integer followers;
    private Integer publicRepos;

    // ── 让「关于我」更丰富的几项，和注册用户那套字段对齐 ──
    private String school;
    private String company;
    private String jobTitle;
    private String hobbies;
    private List<String> photos;

    /** 可选：填了就顺便改后台登录密码，留空表示不改 */
    private String newPassword;

    /** 改密码时必填，用来确认是本人在操作 */
    private String currentPassword;
}
