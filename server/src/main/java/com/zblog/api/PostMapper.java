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
        // post.commentsCount 这个冗余计数没人维护，一直是 0；点赞也没有列。
        // 单篇场景交给带计数的重载去算真实值，这里退化成 0 只作兜底。
        return toPost(post, 0, post.getCommentsCount() == null ? 0 : post.getCommentsCount());
    }

    /**
     * 带上真实的点赞数、已审评论数。列表/单篇都从 post_likes、comments 两张表
     * 现算 —— commentsCount 那个冗余列没人维护、一直是 0。调用方（BlogService）
     * 一次批量数好一页的数，再传进来，避免逐篇 N 次查库。
     */
    public PostDto toPost(Post post, int likes, int comments) {
        return toPost(post, likes, comments, false);
    }

    public PostDto toPost(Post post, int likes, int comments, boolean liked) {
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
                comments,
                likes,
                liked,
                Boolean.TRUE.equals(post.getPinned()),
                !Boolean.FALSE.equals(post.getSyncPhotos()),
                post.getViews() == null ? 0 : post.getViews(),
                post.getCreatedAt().toString(),
                post.getUpdatedAt().toString());
    }

    public CommentDto toComment(Comment comment) {
        // 委托 CommentDto.of：author 兜底逻辑两边一致，顺带带上 parentId/replyTo，
        // 公开接口的评论也能表达回复关系。调用点在 BlogService 的事务里，LAZY 安全。
        return CommentDto.of(comment);
    }

    private static String orEmpty(String s) {
        return s == null ? "" : s;
    }
}
