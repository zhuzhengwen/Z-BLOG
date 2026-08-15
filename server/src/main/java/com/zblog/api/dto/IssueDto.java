package com.zblog.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

/**
 * GitHub Issue 的 JSON 形状。
 *
 * 注意这里【故意没有】pull_request 字段 —— 前端 api.js:83 会用
 * data.filter(i => !i.pull_request) 过滤，多一个字段整篇文章就消失了。
 */
public record IssueDto(
        int number,
        String title,
        String body,
        String state,
        List<LabelDto> labels,
        UserRefDto user,
        /* 数字，不是数组：render.js:287 直接当计数渲染 */
        int comments,
        @JsonProperty("html_url") String htmlUrl,
        @JsonProperty("created_at") String createdAt,
        @JsonProperty("updated_at") String updatedAt) {
}
