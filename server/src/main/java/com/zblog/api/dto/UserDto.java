package com.zblog.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

/** /users/:login 的完整用户对象（侧边栏用，见 app.js:414-441） */
public record UserDto(
        String login,
        String name,
        @JsonProperty("avatar_url") String avatarUrl,
        String bio,
        String location,
        String blog,
        @JsonProperty("html_url") String htmlUrl,
        int followers,
        @JsonProperty("public_repos") int publicRepos) {
}
