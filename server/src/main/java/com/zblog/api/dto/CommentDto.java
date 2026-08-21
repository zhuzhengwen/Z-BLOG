package com.zblog.api.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class CommentDto {
    private final long id;
    private final String body;
    private final AuthorDto author;
    private final String createdAt;
    private final String updatedAt;
}
