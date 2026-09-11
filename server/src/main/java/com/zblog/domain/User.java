package com.zblog.domain;

import javax.persistence.*;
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

    /**
     * 朋友圈顶部的「背景墙」。App 里像微信朋友圈那样占顶部一大块，
     * 只有本人（登录者）能改。用户没设时前端会自己兜底一张渐变色。
     */
    @Column(name = "cover_url", nullable = false, length = 512)
    private String coverUrl = "";

    // ── 更丰富的个人资料：注册用户空间的「关于我」由这些字段渲染 ──
    // 都可空、默认空串；本人在「我的资料」里改。

    @Column(nullable = false, length = 128)
    private String school = "";

    @Column(nullable = false, length = 128)
    private String company = "";

    @Column(name = "job_title", nullable = false, length = 128)
    private String jobTitle = "";

    /** 爱好，逗号分隔，前台渲染成标签 */
    @Column(nullable = false, length = 255)
    private String hobbies = "";

    /** 个人照片：一批图片 URL，换行分隔（一张一行）。只本人读写 */
    @Column(nullable = false, columnDefinition = "text")
    private String photos = "";

    @Column(nullable = false)
    private Integer followers = 0;

    @Column(name = "public_repos", nullable = false)
    private Integer publicRepos = 0;

    /** 站长标记：/users/:login 与文章作者展示都取这条 */
    @Column(name = "is_owner", nullable = false)
    private Boolean owner = false;

    /** 登录密码哈希；只有注册过或站长设过密码的账号才有，评论作者留空 */
    @Column(name = "password_hash", length = 255)
    private String passwordHash;

    /**
     * 'owner'  站长，能进后台改站点配置
     * 'reader' 注册用户，只能管自己空间里的内容
     *
     * 和 owner 那个布尔列是冗余的，但 owner 还被 GithubCompatController
     * 的 /users/:login 读着，两者由 AccountService 一起维护。
     */
    @Column(nullable = false, length = 16)
    private String role = "reader";

    /**
     * 'active'   可登录
     * 'pending'  注册后待站长审核
     * 'rejected' 站长驳回
     *
     * 存量行（评论作者）是 active，但它们没有 passwordHash，照样登不进来。
     */
    @Column(nullable = false, length = 16)
    private String status = "active";

    /** 站长做出审核动作的时间，仅供回溯 */
    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    /**
     * 最后一次活跃时间：AccountStatusFilter 每请求节流上报。
     * 通讯录据此显示好友「在线 / 几分钟前活跃」。NULL = 从没上报过，按离线处理。
     */
    @Column(name = "last_seen_at")
    private Instant lastSeenAt;

    /**
     * 这个空间的音乐播放器「打开页面是否立刻自动播放」。
     * 默认开，跟着空间主人走 —— 前台播放器读它决定要不要自动接管。
     */
    @Column(name = "music_autoplay", nullable = false)
    private Boolean musicAutoplay = true;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }
}
