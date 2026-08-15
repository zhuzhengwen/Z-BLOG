package com.zblog.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Getter;

/** /repos/:owner/:repo —— 侧边栏的 star / fork 数（app.js:444-449） */
@Getter
@AllArgsConstructor
public class RepoDto {
    private final String name;

    @JsonProperty("full_name")
    private final String fullName;

    private final String description;

    @JsonProperty("html_url")
    private final String htmlUrl;

    @JsonProperty("stargazers_count")
    private final int stargazersCount;

    @JsonProperty("forks_count")
    private final int forksCount;

    @JsonProperty("open_issues_count")
    private final int openIssuesCount;
}
