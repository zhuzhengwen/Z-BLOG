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

    /**
     * 显示多少天。不传 = 不动现有期限（编辑时只改文字的常见情形），
     * 0 = 不限期，N = 从现在起 N 天后自动不再显示。
     */
    private Integer expiresInDays;
}
