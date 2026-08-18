package com.zblog.domain;

import javax.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/**
 * 由区块搭起来的页面。
 *
 * layout 是一棵区块树的 JSON，服务端只当字符串存取、不解释内容 ——
 * 「有哪些区块类型、各自什么参数」定义在前端的 js/blocks.js 里，
 * 前台渲染器和后台属性面板共用那一份。放到后端就得维护两套 schema。
 */
@Entity
@Table(name = "pages")
@Getter
@Setter
public class Page {

    /** 命中这个 slug 的页面一旦发布，就接管前台首页 */
    public static final String HOME_SLUG = "home";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 64)
    private String slug;

    @Column(nullable = false, length = 128)
    private String title;

    @Column(length = 255)
    private String description;

    @Column(nullable = false, columnDefinition = "text")
    private String layout = "[]";

    @Column(nullable = false)
    private Boolean published = false;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    /** 这个页面属于谁。NULL = 站点公共内容，语义同 Photo#owner */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "owner_id")
    private User owner;

}
