package com.zblog.account;

import lombok.Getter;
import lombok.Setter;

import java.util.List;

/**
 * 「我的资料」表单。任何登录用户改自己的资料时用它。
 *
 * 每个字段传 null 表示不改这一项，传空串（photos 传空数组）表示清空 ——
 * 这套语义和 AccountService#updateSelf 里的判空一一对应。
 *
 * login / 密码不在这里：账号名改不了，密码走独立的 /api/auth/me/password。
 */
@Getter
@Setter
public class SelfProfileUpdate {
    private String name;
    private String bio;
    private String avatarUrl;
    private String blog;
    private String location;
    private String coverUrl;

    // ── 让「关于我」更丰富的几项 ──
    private String school;
    private String company;
    private String jobTitle;
    /** 爱好，逗号分隔 */
    private String hobbies;
    /** 个人照片 URL 列表 */
    private List<String> photos;
}
