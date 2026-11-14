package com.zblog.api.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;

import java.util.List;

/**
 * 一篇文章的对外形状。
 *
 * 字段名就是字段名 —— 驼峰、见名知意。v2 早期这个类叫 IssueDto，为了让
 * 前端不改代码就能从 api.github.com 切过来，字段全按 GitHub Issue 的形状
 * 起名（created_at、html_url、comments 是个数字…）。数据早就不在 GitHub 了，
 * 那层伪装只剩下让人困惑的份。
 */
@Getter
@AllArgsConstructor
public class PostDto {

    /** 文章编号，出现在链接里（#/post/12），建后不变 */
    private final int number;

    private final String title;
    private final String body;

    /** "open" = 已发布，"closed" = 下架 */
    private final String state;

    private final List<LabelDto> labels;
    private final AuthorDto author;

    /** 评论【条数】，不是评论列表 */
    private final int comments;

    /** 点赞数（来自 post_likes 表，App 朋友圈点的赞也算在内） */
    private final int likes;
    private final boolean liked;

    private final boolean pinned;
    /** 这篇文章的正文图片是否出现在门户相册里 */
    private final boolean syncPhotos;
    private final int views;

    private final String createdAt;
    private final String updatedAt;
}
