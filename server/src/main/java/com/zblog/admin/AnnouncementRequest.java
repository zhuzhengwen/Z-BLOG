package com.zblog.admin;

import lombok.Getter;
import lombok.Setter;

/** 新增 / 编辑一条公告的请求体 */
@Getter
@Setter
public class AnnouncementRequest {

    private String title = "";

    /** 正文，纯文本 */
    private String body = "";

    /** 挂着 / 下架；不传当作挂着 */
    private Boolean active;
}
