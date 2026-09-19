package com.zblog.admin;

import com.zblog.domain.Announcement;
import lombok.AllArgsConstructor;
import lombok.Getter;

/** 公告的对外形状。前台和后台用同一个：字段就这几个，没必要分两份 */
@Getter
@AllArgsConstructor
public class AnnouncementDto {
    private final Long id;
    private final String title;
    private final String body;
    private final boolean active;
    /** 到期时刻；不限期时空串。前台不看它（后端已经过滤过），后台列表要显示 */
    private final String expiresAt;
    /** 现在还显示得出来吗：挂着 + 没过期。后台列表直接用它标状态 */
    private final boolean live;
    /** 发布人昵称（没设昵称回落到 login）；作者被注销时空串 */
    private final String authorName;
    private final String createdAt;
    private final String updatedAt;

    public static AnnouncementDto of(Announcement a) {
        com.zblog.domain.User author = a.getAuthor();
        String authorName = author == null
                ? ""
                : (author.getName() != null && !author.getName().isEmpty() ? author.getName() : author.getLogin());

        boolean active = Boolean.TRUE.equals(a.getActive());
        boolean expired = a.getExpiresAt() != null && !a.getExpiresAt().isAfter(java.time.Instant.now());

        return new AnnouncementDto(
                a.getId(),
                a.getTitle() == null ? "" : a.getTitle(),
                a.getBody() == null ? "" : a.getBody(),
                active,
                a.getExpiresAt() == null ? "" : a.getExpiresAt().toString(),
                active && !expired,
                authorName,
                a.getCreatedAt().toString(),
                a.getUpdatedAt().toString());
    }
}
