package com.zblog.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Getter;

/** /users/:login 的完整用户对象（侧边栏用，见 app.js:414-441） */
@Getter
@AllArgsConstructor
public class UserDto {
    private final String login;
    private final String name;

    @JsonProperty("avatar_url")
    private final String avatarUrl;

    private final String bio;
    private final String location;
    private final String blog;

    @JsonProperty("html_url")
    private final String htmlUrl;

    private final int followers;

    @JsonProperty("public_repos")
    private final int publicRepos;
}
