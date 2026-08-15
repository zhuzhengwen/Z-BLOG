package com.zblog.api;

import com.zblog.api.dto.*;
import com.zblog.domain.Comment;
import com.zblog.domain.Label;
import com.zblog.domain.Post;
import com.zblog.domain.User;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Comparator;
import java.util.List;
import java.util.Map;

/**
 * 把数据库实体转成 GitHub API 的 JSON 形状。
 *
 * 这是整个 v2 的关键：只要这里吐出的字段和 GitHub 一致，
 * 前端 5000+ 行 (render.js / app.js / photos.js / music.js) 就一行都不用改。
 *
 * 字段依据（改动前请先核对这些调用点）：
 *   render.js:271  issue.user.avatar_url / login   —— 详情页无保护直接取，user 必须存在
 *   render.js:401  `${issue.user.avatar_url}&s=40` —— 头像 URL 必须自带 "?" 查询串
 *   render.js:306  `#${t.color}`                   —— label.color 不能带 "#"
 *   render.js:287  issue.comments                  —— 数字，不是数组
 *   api.js:83      data.filter(i => !i.pull_request) —— 我们永远不输出这个字段
 */
@Component
public class IssueMapper {

    private final String siteUrl;

    public IssueMapper(@Value("${zblog.site-url:}") String siteUrl) {
        this.siteUrl = siteUrl == null ? "" : siteUrl.replaceAll("/+$", "");
    }

    /** 头像兜底：保证结尾能安全拼接 "&s=40" */
    private static String normalizeAvatar(String url, String login) {
        String safeLogin = (login == null || login.isBlank()) ? "ghost" : login;
        if (url == null || url.isBlank()) {
            return "https://github.com/" + safeLogin + ".png?v=4";
        }
        // 已有查询串就直接用，否则补一个，避免前端拼出 "...png&s=40" 这种坏 URL
        return url.contains("?") ? url : url + "?v=4";
    }

    public UserRefDto toUserRef(User user) {
        if (user == null) {
            return new UserRefDto("ghost", normalizeAvatar(null, "ghost"), "");
        }
        return new UserRefDto(
                user.getLogin(),
                normalizeAvatar(user.getAvatarUrl(), user.getLogin()),
                user.getHtmlUrl() == null ? "" : user.getHtmlUrl());
    }

    public UserDto toUser(User user) {
        return new UserDto(
                user.getLogin(),
                (user.getName() == null || user.getName().isBlank()) ? user.getLogin() : user.getName(),
                normalizeAvatar(user.getAvatarUrl(), user.getLogin()),
                user.getBio() == null ? "" : user.getBio(),
                user.getLocation() == null ? "" : user.getLocation(),
                user.getBlog() == null ? "" : user.getBlog(),
                user.getHtmlUrl() == null ? "" : user.getHtmlUrl(),
                user.getFollowers() == null ? 0 : user.getFollowers(),
                user.getPublicRepos() == null ? 0 : user.getPublicRepos());
    }

    public LabelDto toLabel(Label label) {
        // 去掉可能被误存进来的 "#"，前端会自己加
        String color = label.getColor() == null ? "64748b" : label.getColor();
        return new LabelDto(
                label.getName(),
                color.startsWith("#") ? color.substring(1) : color,
                label.getDescription() == null ? "" : label.getDescription());
    }

    public IssueDto toIssue(Post post) {
        List<LabelDto> labels = post.getLabels().stream()
                // Set 无序，固定按名字排，避免同一篇文章两次请求标签顺序不一样
                .sorted(Comparator.comparing(Label::getName))
                .map(this::toLabel)
                .toList();

        String htmlUrl = (post.getHtmlUrl() == null || post.getHtmlUrl().isBlank())
                ? siteUrl + "/#/post/" + post.getNumber()
                : post.getHtmlUrl();

        return new IssueDto(
                post.getNumber(),
                post.getTitle(),
                post.getBody() == null ? "" : post.getBody(),
                post.getState(),
                labels,
                toUserRef(post.getAuthor()),
                post.getCommentsCount() == null ? 0 : post.getCommentsCount(),
                htmlUrl,
                post.getCreatedAt().toString(),
                post.getUpdatedAt().toString());
    }

    public CommentDto toComment(Comment comment) {
        return new CommentDto(
                comment.getId(),
                comment.getBody() == null ? "" : comment.getBody(),
                toUserRef(comment.getAuthor()),
                comment.getCreatedAt().toString(),
                comment.getUpdatedAt().toString());
    }

    public RepoDto toRepo(String owner, String repo, Map<String, String> settings) {
        return new RepoDto(
                repo,
                owner + "/" + repo,
                settings.getOrDefault("description", ""),
                settings.getOrDefault("html_url",
                        siteUrl.isBlank() ? "https://github.com/" + owner + "/" + repo : siteUrl),
                parseInt(settings.get("stargazers_count")),
                parseInt(settings.get("forks_count")),
                parseInt(settings.get("open_issues_count")));
    }

    private static int parseInt(String s) {
        if (s == null || s.isBlank()) return 0;
        try {
            return Integer.parseInt(s.trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
