package com.zblog.admin;

import com.zblog.domain.AppCategory;
import lombok.AllArgsConstructor;
import lombok.Getter;

/** 应用分类的对外形状，后台管理和前台门户 config 共用一份 */
@Getter
@AllArgsConstructor
public class AppCategoryDto {

    private final Long id;
    private final String title;
    private final int sortOrder;

    public static AppCategoryDto of(AppCategory c) {
        return new AppCategoryDto(
                c.getId(),
                c.getTitle(),
                c.getSortOrder() == null ? 0 : c.getSortOrder());
    }
}
