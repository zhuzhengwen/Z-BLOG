package com.zblog.admin;

import lombok.Getter;
import lombok.Setter;

/** 新建 / 编辑标签的请求体 */
@Getter
@Setter
public class LabelRequest {

    private String name;

    /** 十六进制且不带 #，前端 render.js 会自己拼 */
    private String color = "64748b";

    private String description = "";
}
