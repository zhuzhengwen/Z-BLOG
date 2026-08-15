package com.zblog.api.dto;

/** color 不带 "#"，前端 render.js:306 会自己拼 */
public record LabelDto(String name, String color, String description) {
}
