package com.zblog.api.dto;

import com.zblog.domain.Comment;
import com.zblog.domain.User;
import lombok.AllArgsConstructor;
import lombok.Getter;
import org.springframework.util.StringUtils;

@Getter
@AllArgsConstructor
public class CommentDto {
    private final long id;
    private final String body;
    private final AuthorDto author;
    private final String createdAt;
    private final String updatedAt;
    /** 被回复的评论 id；null = 顶层评论 */
    private final Long parentId;
    /** 被回复者昵称（「回复 @X」用）；null = 顶层评论 */
    private final String replyTo;

    /** 统一的实体 → DTO：App 侧与公开接口共用。必须在事务内调用（author/parent 是 LAZY） */
    public static CommentDto of(Comment c) {
        User u = c.getAuthor();
        AuthorDto author = u == null
                ? new AuthorDto("ghost", "已注销", "")
                : new AuthorDto(
                    u.getLogin(),
                    u.getName() == null || u.getName().isEmpty() ? u.getLogin() : u.getName(),
                    u.getAvatarUrl() == null ? "" : u.getAvatarUrl());

        Long parentId = null;
        String replyTo = null;
        Comment parent = c.getParent();
        if (parent != null) {
            // getId() 不触发懒加载；getAuthor() 会，调用方得在事务里
            parentId = parent.getId();
            User pu = parent.getAuthor();
            if (pu != null) {
                replyTo = StringUtils.hasText(pu.getName()) ? pu.getName() : pu.getLogin();
            }
        }

        return new CommentDto(
                c.getId(),
                c.getBody() == null ? "" : c.getBody(),
                author,
                c.getCreatedAt().toString(),
                c.getUpdatedAt().toString(),
                parentId,
                replyTo);
    }

    /** 兼容旧调用（没有回复概念时按顶层评论构造） */
    public CommentDto(long id, String body, AuthorDto author, String createdAt, String updatedAt) {
        this(id, body, author, createdAt, updatedAt, null, null);
    }
}
