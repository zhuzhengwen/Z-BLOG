package com.zblog.admin;

import lombok.Getter;
import lombok.Setter;

/** 新建 / 编辑应用图标的请求体 */
@Getter
@Setter
public class AppRequest {

    /** 只在新建时有意义；改名会让 /a/{appKey} 这样的旧链接失效，所以更新时忽略 */
    private String appKey;

    private String title;

    /** blog / photos / page / link / me，取值由前端 js/modules.js 定义 */
    private String module;

    private String icon;
    private String color;
    private String description;

    /** 该实例自己的配置，必须是一个 JSON 对象的字符串 */
    private String config;

    /** public / user / owner */
    private String visibility;

    private Integer sortOrder;
    private Boolean enabled;
}
