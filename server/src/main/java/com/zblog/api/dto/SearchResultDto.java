package com.zblog.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Getter;

import java.util.List;

/** /search/issues 的返回形状（api.js:117 / api.js:127） */
@Getter
@AllArgsConstructor
public class SearchResultDto {

    @JsonProperty("total_count")
    private final long totalCount;

    @JsonProperty("incomplete_results")
    private final boolean incompleteResults;

    private final List<IssueDto> items;
}
