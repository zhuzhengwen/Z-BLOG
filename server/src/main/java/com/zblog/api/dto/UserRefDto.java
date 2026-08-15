package com.zblog.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

/** 文章作者 / 评论作者的精简用户对象 */
public record UserRefDto(
        String login,
        @JsonProperty("avatar_url") String avatarUrl,
        @JsonProperty("html_url") String htmlUrl) {
}
