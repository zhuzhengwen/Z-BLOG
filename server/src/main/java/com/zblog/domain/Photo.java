package com.zblog.domain;

import javax.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/**
 * 相册照片。
 *
 * 原先照片墙是从带 image 标签的文章正文里正则提图，等于"想传张照片得先写篇文章"。
 * 这张表让后台可以直接上传图片进相册，与文章彻底解耦。
 */
@Entity
@Table(name = "photos")
@Getter
@Setter
public class Photo {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** /uploads/... 相对地址，或站外图片的完整 URL */
    @Column(nullable = false, length = 512)
    private String url;

    @Column(nullable = false, length = 255)
    private String title = "";

    /** 相册名，空串表示未分组 */
    @Column(nullable = false, length = 64)
    private String album = "";

    @Column(length = 512)
    private String description;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

    /** 拍摄时间，留空则前台按 createdAt 归年月 */
    @Column(name = "taken_at")
    private Instant takenAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    /**
     * 这张照片属于谁。NULL = 站点公共内容，等同于站长的空间 ——
     * V7 迁移跑的时候库里未必已经有站长那一行，所以不能设 NOT NULL。
     * 查询侧统一由 OwnerScope 把「NULL 或站长 id」当成同一个空间。
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "owner_id")
    private User owner;

}
