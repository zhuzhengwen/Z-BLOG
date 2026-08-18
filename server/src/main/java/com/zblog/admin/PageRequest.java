package com.zblog.admin;

import lombok.Getter;
import lombok.Setter;

/** 新建 / 编辑页面的请求体 */
@Getter
@Setter
public class PageRequest {

    /** 只允许小写字母、数字和连字符；前台路由 #/p/{slug} 直接用它 */
    private String slug;

    private String title;

    private String description = "";

    /** 区块树 JSON，必须是一个数组 */
    private String layout = "[]";

    private Boolean published = Boolean.FALSE;
}
