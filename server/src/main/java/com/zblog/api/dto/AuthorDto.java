package com.zblog.api.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;

/** 文章作者 / 评论作者的精简形状：够渲染一行署名就行 */
@Getter
@AllArgsConstructor
public class AuthorDto {
    private final String login;
    private final String name;
    private final String avatarUrl;
}
