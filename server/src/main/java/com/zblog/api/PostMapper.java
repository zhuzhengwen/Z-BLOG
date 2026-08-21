package com.zblog.api;

import com.zblog.api.dto.AuthorDto;
import com.zblog.api.dto.CommentDto;
import com.zblog.api.dto.LabelDto;
import com.zblog.api.dto.PostDto;
import com.zblog.domain.Comment;
import com.zblog.domain.Label;
import com.zblog.domain.Post;
import com.zblog.domain.User;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.Comparator;
import java.util.List;
import java.util.stream.Collectors;

/**
 * 实体 → 对外 DTO。
 *
 * 前身是 IssueMapper，职责是把实体伪装成 GitHub Issue 的 JSON。数据全在
 * 自己库里之后，那层伪装没有任何人受益：字段照实命名，头像为空就是空
 * （前端画一个首字母色块），而不是去 github.com 拼一个未必存在的头像地址。
 */
@Component
public class PostMapper {

    public AuthorDto toAuthor(User user) {
        if (user == null) {
            // 作者被删掉的历史内容。给一个占位而不是 null —— 前端到处
            // 直接取 author.login，null 会让整篇文章渲染不出来
            return new AuthorDto("ghost", "已注销", "");
        }
        return new AuthorDto(
                user.getLogin(),
                StringUtils.hasText(user.getName()) ? user.getName() : user.getLogin(),
                orEmpty(user.getAvatarUrl()));
    }

    public LabelDto toLabel(Label label) {
        // 去掉可能被误存进来的 "#"，前端会自己加
        String color = label.getColor() == null ? "64748b" : label.getColor();
        return new LabelDto(
                label.getName(),
                color.startsWith("#") ? color.substring(1) : color,
                orEmpty(label.getDescription()));
    }

    public PostDto toPost(Post post) {
        List<LabelDto> labels = post.getLabels().stream()
                // Set 无序，固定按名字排，避免同一篇文章两次请求标签顺序不一样
                .sorted(Comparator.comparing(Label::getName))
                .map(this::toLabel)
                .collect(Collectors.toList());

        return new PostDto(
                post.getNumber(),
                post.getTitle(),
                orEmpty(post.getBody()),
                post.getState(),
                labels,
                toAuthor(post.getAuthor()),
                post.getCommentsCount() == null ? 0 : post.getCommentsCount(),
                Boolean.TRUE.equals(post.getPinned()),
                post.getViews() == null ? 0 : post.getViews(),
                post.getCreatedAt().toString(),
                post.getUpdatedAt().toString());
    }

    public CommentDto toComment(Comment comment) {
        return new CommentDto(
                comment.getId(),
                orEmpty(comment.getBody()),
                toAuthor(comment.getAuthor()),
                comment.getCreatedAt().toString(),
                comment.getUpdatedAt().toString());
    }

    private static String orEmpty(String s) {
        return s == null ? "" : s;
    }
}
