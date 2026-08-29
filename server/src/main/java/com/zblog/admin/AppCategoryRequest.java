package com.zblog.admin;

import lombok.Getter;
import lombok.Setter;

/** 新建 / 编辑应用分类的请求体 */
@Getter
@Setter
public class AppCategoryRequest {

    private String title;
    private Integer sortOrder;
}
