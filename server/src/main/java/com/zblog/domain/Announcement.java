package com.zblog.domain;

import javax.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/**
 * 站点公告。站长发一条，前台博客顶部横幅和 App 朋友圈顶部卡片各显示最新的一条。
 *
 * 正文按纯文本处理 —— 公告就一两句话，用不着 Markdown，前台也不必再过一遍消毒。
 * active 是「现在还挂着吗」：下架不删除，过期的留着有据可查，想重新挂出来把开关
 * 拨回去就行。
 */
@Entity
@Table(name = "announcements")
@Getter
@Setter
public class Announcement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 255)
    private String title = "";

    @Column(nullable = false, length = 2000)
    private String body = "";

    /** 挂着 / 下架。前台只取 active 的最新一条 */
    @Column(nullable = false)
    private Boolean active = true;

    /**
     * 到这个时刻之后不再显示；NULL = 不设期限，挂到手动下架为止。
     *
     * 到期只是「前台不显示」，不动 active、也不删记录 —— 站长回头看得到
     * 这条公告挂过、什么时候到的期，想续期把时间往后改就行。
     */
    @Column(name = "expires_at")
    private Instant expiresAt;

    /** 发布人。作者被注销时置空（ON DELETE SET NULL），公告本身留着 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "author_id")
    private User author;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();
}
