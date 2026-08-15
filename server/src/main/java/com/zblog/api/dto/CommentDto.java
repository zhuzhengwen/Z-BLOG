package com.zblog.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

public record CommentDto(
        long id,
        String body,
        UserRefDto user,
        @JsonProperty("created_at") String createdAt,
        @JsonProperty("updated_at") String updatedAt) {
}
