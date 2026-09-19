package com.zblog.admin;

import lombok.AllArgsConstructor;
import lombok.Getter;

import java.util.List;

/**
 * 后台列表 / 编辑用的文章视图。
 *
 * 与对外的 PostDto 刻意分开：后台要看到草稿、阅读量这些
 * 不该出现在公开接口里的字段，两者演化方向也不同。
 */
@Getter
@AllArgsConstructor
public class AdminPostDto {
    private final int number;
    private final String title;
    private final String body;
    private final String state;
    private final boolean pinned;
    private final boolean syncPhotos;
    private final int views;
    private final int comments;
    private final List<String> labels;
    /** 显式挂上的菜单 id，编辑器回填用 */
    private final List<Long> menus;
    /** 同一批菜单的名字，列表页直接显示，省得前端再查一次 */
    private final List<String> menuTitles;
    /** 作者昵称（没设昵称回落到 login）。站长视角列表要能看出这篇是谁写的 */
    private final String authorName;
    /** 作者登录名，保留一份稳定 id，前端要跳作者主页时用 */
    private final String authorLogin;
    /** 作者头像地址；没设头像就是空串，前端回落到首字母色块 */
    private final String authorAvatarUrl;
    private final String createdAt;
    private final String updatedAt;
}
