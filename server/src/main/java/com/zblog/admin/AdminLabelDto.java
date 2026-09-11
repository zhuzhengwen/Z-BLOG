package com.zblog.admin;

import lombok.AllArgsConstructor;
import lombok.Getter;

/**
 * 后台的标签视图。
 *
 * 比公开的 api.dto.LabelDto 多一个 posts 计数 —— 删标签前站长得知道
 * 这个标签下还挂着多少篇文章。
 */
@Getter
@AllArgsConstructor
public class AdminLabelDto {
    private final Long id;
    private final String name;
    private final String color;
    private final String description;
    private final long posts;
    /** 创建者昵称（无主标签为空串）；站长的全站列表里用来看是谁建的 */
    private final String ownerName;
    /** 创建者登录名（无主为空串） */
    private final String ownerLogin;
}
