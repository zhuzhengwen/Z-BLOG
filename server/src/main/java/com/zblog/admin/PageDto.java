package com.zblog.admin;

import com.zblog.domain.Page;
import lombok.AllArgsConstructor;
import lombok.Getter;

/** 页面的对外形状；layout 原样透传，服务端不解释里面的内容 */
@Getter
@AllArgsConstructor
public class PageDto {
    private final Long id;
    private final String slug;
    private final String title;
    private final String description;
    private final String layout;
    private final boolean published;
    /** 区块数量，列表页显示用，省得前端为了个数字去解析 JSON */
    private final int blocks;
    private final String updatedAt;

    public static PageDto of(Page p, int blocks) {
        return new PageDto(
                p.getId(),
                p.getSlug(),
                p.getTitle(),
                p.getDescription() == null ? "" : p.getDescription(),
                p.getLayout(),
                Boolean.TRUE.equals(p.getPublished()),
                blocks,
                p.getUpdatedAt().toString());
    }
}
