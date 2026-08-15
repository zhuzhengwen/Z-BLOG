package com.zblog.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Getter;

/** 文章作者 / 评论作者的精简用户对象 */
@Getter
@AllArgsConstructor
public class UserRefDto {
    private final String login;

    @JsonProperty("avatar_url")
    private final String avatarUrl;

    @JsonProperty("html_url")
    private final String htmlUrl;
}
