package com.zblog.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

/** /search/issues 的返回形状（api.js:117 / api.js:127） */
public record SearchResultDto(
        @JsonProperty("total_count") long totalCount,
        @JsonProperty("incomplete_results") boolean incompleteResults,
        List<IssueDto> items) {
}
