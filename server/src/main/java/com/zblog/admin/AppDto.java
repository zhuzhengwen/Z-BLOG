package com.zblog.admin;

import com.zblog.domain.App;
import lombok.AllArgsConstructor;
import lombok.Getter;

/**
 * 应用图标的对外形状，后台和前台门户共用一份。
 *
 * config 原样透传成字符串而不是解析成对象：它的形状由 module 决定，
 * 定义在前端 js/modules.js 里，后端解析等于把那份 schema 抄第二遍。
 */
@Getter
@AllArgsConstructor
public class AppDto {

    private final Long id;
    private final String appKey;
    private final String title;
    private final String module;
    private final String icon;
    private final String color;
    private final String description;
    private final String config;
    private final String visibility;
    private final Long categoryId;
    private final int sortOrder;
    private final boolean enabled;

    public static AppDto of(App a) {
        return new AppDto(
                a.getId(),
                a.getAppKey(),
                a.getTitle(),
                a.getModule(),
                a.getIcon() == null ? "" : a.getIcon(),
                a.getColor(),
                a.getDescription() == null ? "" : a.getDescription(),
                a.getConfig() == null ? "{}" : a.getConfig(),
                a.getVisibility(),
                a.getCategoryId(),
                a.getSortOrder() == null ? 0 : a.getSortOrder(),
                !Boolean.FALSE.equals(a.getEnabled()));
    }
}
