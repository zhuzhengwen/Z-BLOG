package com.zblog.account;

import com.zblog.domain.Label;
import com.zblog.domain.Menu;
import com.zblog.domain.Post;
import lombok.Getter;

import java.util.Comparator;
import java.util.List;
import java.util.stream.Collectors;

/**
 * 朋友圈的一条：好友发布的一篇文章。
 *
 * excerpt 在这里就算好（抹掉 Markdown 记号、截断），省得每个客户端各写一份。
 * labels / menuTitles 让卡片能显示文章的标签和所属菜单（顺序和后台/导航一致）。
 * likeCount / liked / commentCount 让卡片直接展示互动数，不必再逐张查一次。
 */
@Getter
public class MomentDto {
    private final Long postId;
    private final String authorLogin;
    private final String authorName;
    private final String authorAvatar;
    private final String authorBlog;
    private final int number;
    private final String title;
    private final String excerpt;
    private final List<String> labels;
    private final List<String> menuTitles;
    private final String createdAt;
    private final long likeCount;
    private final boolean liked;
    private final long commentCount;

    public MomentDto(Post p, String excerpt, long likeCount, boolean liked, long commentCount) {
        this.postId = p.getId();
        this.authorLogin = p.getAuthor().getLogin();
        this.authorName = p.getAuthor().getName() == null || p.getAuthor().getName().isEmpty()
                ? p.getAuthor().getLogin() : p.getAuthor().getName();
        this.authorAvatar = p.getAuthor().getAvatarUrl() == null ? "" : p.getAuthor().getAvatarUrl();
        this.authorBlog = p.getAuthor().getBlog() == null ? "" : p.getAuthor().getBlog();
        this.number = p.getNumber();
        this.title = p.getTitle();
        this.excerpt = excerpt;
        this.labels = p.getLabels().stream()
                .map(Label::getName)
                .sorted(Comparator.naturalOrder())
                .collect(Collectors.toList());
        // 菜单按站长排好的顺序，和导航、后台列表一致
        this.menuTitles = p.getMenus().stream()
                .sorted(Comparator.comparing(m -> m.getSortOrder() == null ? 0 : m.getSortOrder()))
                .map(Menu::getTitle)
                .collect(Collectors.toList());
        this.createdAt = p.getCreatedAt().toString();
        this.likeCount = likeCount;
        this.liked = liked;
        this.commentCount = commentCount;
    }

    /** 兼容旧调用（未提供互动数时全按 0 算） */
    public MomentDto(Post p, String excerpt) {
        this(p, excerpt, 0L, false, 0L);
    }
}
