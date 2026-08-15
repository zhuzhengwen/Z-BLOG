package com.zblog.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/** 用户：既是站长本人，也是评论作者 */
@Entity
@Table(name = "users")
@Getter
@Setter
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 64)
    private String login;

    @Column(length = 128)
    private String name;

    /**
     * 注意：前端 render.js:401 会在此 URL 后面硬拼 "&s=40"，
     * 所以存的时候必须自带查询串（例如 ".../avatar.png?v=4"）。
     * 兜底逻辑见 IssueMapper#normalizeAvatar。
     */
    @Column(name = "avatar_url", nullable = false, length = 512)
    private String avatarUrl = "";

    @Column(length = 512)
    private String bio;

    @Column(length = 128)
    private String location;

    @Column(length = 255)
    private String blog;

    @Column(name = "html_url", nullable = false, length = 512)
    private String htmlUrl = "";

    @Column(nullable = false)
    private Integer followers = 0;

    @Column(name = "public_repos", nullable = false)
    private Integer publicRepos = 0;

    /** 站长标记：/users/:login 与文章作者展示都取这条 */
    @Column(name = "is_owner", nullable = false)
    private Boolean owner = false;

    /** 仅站长需要：登录后台用的密码哈希，评论作者留空 */
    @Column(name = "password_hash", length = 255)
    private String passwordHash;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }
}
