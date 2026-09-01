package com.zblog.admin;

import lombok.Getter;
import lombok.Setter;

import java.util.ArrayList;
import java.util.List;

/** 后台新建 / 编辑文章的请求体 */
@Getter
@Setter
public class AdminPostRequest {

    private String title;
    private String body;

    /** "open" = 已发布，"closed" = 草稿 */
    private String state = "open";

    /** 标签名列表；不存在的会自动创建 */
    private List<String> labels = new ArrayList<>();

    /**
     * 显式指定出现在哪些菜单下的菜单 id。
     *
     * 留空不等于「哪儿都不出现」—— 前台按并集查，带着菜单绑定的标签
     * 同样会出现在那个菜单下。这里填的是标签之外额外挂的位置。
     */
    private List<Long> menus = new ArrayList<>();

    private Boolean pinned = Boolean.FALSE;

    /** 这篇文章的正文图片是否出现在门户相册里 */
    private Boolean syncPhotos = Boolean.TRUE;
}
