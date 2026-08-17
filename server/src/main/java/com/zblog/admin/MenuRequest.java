package com.zblog.admin;

import lombok.Getter;
import lombok.Setter;

/** 新建 / 编辑菜单项的请求体 */
@Getter
@Setter
public class MenuRequest {

    private String title;

    /** "label" = 按标签筛文章，"link" = 跳转 URL */
    private String kind = "label";

    /** kind=label 时是标签名，kind=link 时是 URL */
    private String target = "";

    private String icon = "";

    /** 十六进制且不带 # */
    private String color = "64748b";

    private String description = "";

    private Integer sortOrder;

    private Boolean visible = Boolean.TRUE;
}
