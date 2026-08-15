package com.zblog.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

/** /repos/:owner/:repo —— 侧边栏的 star / fork 数（app.js:444-449） */
public record RepoDto(
        String name,
        @JsonProperty("full_name") String fullName,
        String description,
        @JsonProperty("html_url") String htmlUrl,
        @JsonProperty("stargazers_count") int stargazersCount,
        @JsonProperty("forks_count") int forksCount,
        @JsonProperty("open_issues_count") int openIssuesCount) {
}
