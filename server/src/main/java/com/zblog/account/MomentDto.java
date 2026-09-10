package com.zblog.account;

import com.zblog.domain.Label;
import com.zblog.domain.Menu;
import com.zblog.domain.Post;
import lombok.Getter;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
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
    /** 正文里的图片地址（最多几张），朋友圈卡片直接铺一排缩略图，不必点进文章 */
    private final List<String> images;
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
        this.images = extractImages(p.getBody(), 9);
        this.createdAt = p.getCreatedAt().toString();
        this.likeCount = likeCount;
        this.liked = liked;
        this.commentCount = commentCount;
    }

    /** 兼容旧调用（未提供互动数时全按 0 算） */
    public MomentDto(Post p, String excerpt) {
        this(p, excerpt, 0L, false, 0L);
    }

    // Markdown ![](url) 与 HTML <img src="…"> 两种写法都抓，按出现顺序去重，最多 max 张
    private static final Pattern MD_IMG = Pattern.compile("!\\[[^\\]]*\\]\\(\\s*([^)\\s]+)");
    private static final Pattern HTML_IMG = Pattern.compile("(?i)<img[^>]+src=[\"']([^\"']+)[\"']");

    private static List<String> extractImages(String body, int max) {
        List<String> out = new ArrayList<>();
        if (body == null || body.isEmpty()) return out;
        collect(MD_IMG.matcher(body), out, max);
        collect(HTML_IMG.matcher(body), out, max);
        return out;
    }

    private static void collect(Matcher m, List<String> out, int max) {
        while (out.size() < max && m.find()) {
            String u = m.group(1) == null ? "" : m.group(1).trim();
            if (!u.isEmpty() && !out.contains(u)) out.add(u);
        }
    }
}
