package com.zblog.account;

import com.zblog.domain.Post;
import lombok.Getter;

/**
 * 朋友圈的一条：好友发布的一篇文章。
 *
 * excerpt 在这里就算好（抹掉 Markdown 记号、截断），省得每个客户端各写一份。
 */
@Getter
public class MomentDto {
    private final String authorLogin;
    private final String authorName;
    private final String authorAvatar;
    private final String authorBlog;
    private final int number;
    private final String title;
    private final String excerpt;
    private final String createdAt;

    public MomentDto(Post p, String excerpt) {
        this.authorLogin = p.getAuthor().getLogin();
        this.authorName = p.getAuthor().getName() == null || p.getAuthor().getName().isEmpty()
                ? p.getAuthor().getLogin() : p.getAuthor().getName();
        this.authorAvatar = p.getAuthor().getAvatarUrl() == null ? "" : p.getAuthor().getAvatarUrl();
        this.authorBlog = p.getAuthor().getBlog() == null ? "" : p.getAuthor().getBlog();
        this.number = p.getNumber();
        this.title = p.getTitle();
        this.excerpt = excerpt;
        this.createdAt = p.getCreatedAt().toString();
    }
}
