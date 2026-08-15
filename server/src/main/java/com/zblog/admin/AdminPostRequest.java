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

    private Boolean pinned = Boolean.FALSE;
}
