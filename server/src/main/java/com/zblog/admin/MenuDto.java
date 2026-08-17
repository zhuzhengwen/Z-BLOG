package com.zblog.admin;

import com.zblog.domain.Menu;
import lombok.AllArgsConstructor;
import lombok.Getter;

/** 菜单项的对外形状。后台和前台公开接口共用一份，菜单没有需要藏起来的字段。 */
@Getter
@AllArgsConstructor
public class MenuDto {
    private final Long id;
    private final String title;
    private final String kind;
    private final String target;
    private final String icon;
    private final String color;
    private final String description;
    private final int sortOrder;
    private final boolean visible;

    public static MenuDto of(Menu m) {
        return new MenuDto(
                m.getId(),
                m.getTitle(),
                m.getKind(),
                m.getTarget(),
                m.getIcon(),
                m.getColor(),
                m.getDescription() == null ? "" : m.getDescription(),
                m.getSortOrder() == null ? 0 : m.getSortOrder(),
                !Boolean.FALSE.equals(m.getVisible()));
    }
}
