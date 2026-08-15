package com.zblog.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Getter;

import java.util.List;

/**
 * GitHub Issue 的 JSON 形状。
 *
 * 注意这里【故意没有】pull_request 字段 —— 前端 api.js:83 会用
 * data.filter(i => !i.pull_request) 过滤，多一个字段整篇文章就消失了。
 */
@Getter
@AllArgsConstructor
public class IssueDto {
    private final int number;
    private final String title;
    private final String body;
    private final String state;
    private final List<LabelDto> labels;
    private final UserRefDto user;

    /** 数字，不是数组：render.js:287 直接当计数渲染 */
    private final int comments;

    @JsonProperty("html_url")
    private final String htmlUrl;

    @JsonProperty("created_at")
    private final String createdAt;

    @JsonProperty("updated_at")
    private final String updatedAt;
}
