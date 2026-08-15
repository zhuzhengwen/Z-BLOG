package com.zblog.api.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;

/** color 不带 "#"，前端 render.js:306 会自己拼 */
@Getter
@AllArgsConstructor
public class LabelDto {
    private final String name;
    private final String color;
    private final String description;
}
