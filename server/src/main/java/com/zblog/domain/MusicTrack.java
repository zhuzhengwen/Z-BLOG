package com.zblog.domain;

import javax.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/**
 * 音乐播放器的一首歌。
 *
 * 和 {@link Photo} 同一套归属模型：owner 为空表示站点公共内容，等同站长的空间。
 * status 决定它出不出现在前台播放器里 —— 注册用户上传落 pending，站长审核通过
 * （approved）后才在其空间的播放器里播放；站长自己上传的直接 approved。
 */
@Entity
@Table(name = "music_tracks")
@Getter
@Setter
public class MusicTrack {

    public static final String APPROVED = "approved";
    public static final String PENDING  = "pending";
    public static final String REJECTED = "rejected";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /**
     * 这首歌属于谁。NULL = 站点公共内容，等同站长空间 —— 与 photos 表一致，
     * 查询侧由「站长空间额外带上 owner_id 为空」的规则把两者归到一处。
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "owner_id")
    private User owner;

    @Column(nullable = false, length = 255)
    private String title = "";

    @Column(nullable = false, length = 255)
    private String artist = "";

    /** /uploads/... 相对地址，或站外音频的完整 URL */
    @Column(nullable = false, length = 512)
    private String url;

    /** 封面图 URL，空串表示用默认唱片图案 */
    @Column(nullable = false, length = 512)
    private String cover = "";

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

    @Column(nullable = false, length = 16)
    private String status = APPROVED;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();
}
