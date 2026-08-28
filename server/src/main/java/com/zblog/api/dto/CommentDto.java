package com.zblog.api.dto;

import com.zblog.domain.Comment;
import com.zblog.domain.User;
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

    /** 用给 App 侧构造：作者的 name 兜底 login，头像空串兜底 */
    public static CommentDto of(Comment c) {
        User u = c.getAuthor();
        AuthorDto author = u == null
                ? new AuthorDto("ghost", "已注销", "")
                : new AuthorDto(
                    u.getLogin(),
                    u.getName() == null || u.getName().isEmpty() ? u.getLogin() : u.getName(),
                    u.getAvatarUrl() == null ? "" : u.getAvatarUrl());
        return new CommentDto(
                c.getId(),
                c.getBody() == null ? "" : c.getBody(),
                author,
                c.getCreatedAt().toString(),
                c.getUpdatedAt().toString());
    }
}
