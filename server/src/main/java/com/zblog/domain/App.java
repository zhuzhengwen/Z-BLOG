package com.zblog.domain;

import javax.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/**
 * 门户首页上的一个应用图标。
 *
 * 和 Menu 很容易搞混，界限是层级：
 *   App  是门户上的一个应用（博客、相册、外链…），点了离开门户进到应用里
 *   Menu 是【博客这一个应用内部】的栏目导航，点了在博客里筛文章
 *
 * config 是这个实例自己的设置，形状由 module 决定，服务端只当字符串存取 ——
 * 「有哪些模块类型、各自能配什么」定义在前端的 js/modules.js 里，
 * 门户渲染器和后台配置面板共用那一份。放到后端就得维护两套 schema，
 * 和 Page#layout 是同一个取舍。
 */
@Entity
@Table(name = "apps")
@Getter
@Setter
public class App {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 路由用的稳定标识，前台 /a/{appKey}；建后不改 */
    @Column(name = "app_key", nullable = false, unique = true, length = 32)
    private String appKey;

    @Column(nullable = false, length = 64)
    private String title;

    /** blog / photos / page / link / me，取值由前端 js/modules.js 定义 */
    @Column(nullable = false, length = 32)
    private String module;

    /** emoji，或 /uploads/... 图片地址 */
    @Column(nullable = false, length = 255)
    private String icon = "";

    /** 十六进制且【不带 #】，与 Label#color、Menu#color 同一约定 */
    @Column(nullable = false, length = 8)
    private String color = "64748b";

    @Column(length = 255)
    private String description;

    @Column(nullable = false, columnDefinition = "text")
    private String config = "{}";

    /** public = 所有人可见，user = 登录后可见，owner = 仅站长可见 */
    @Column(nullable = false, length = 16)
    private String visibility = "public";

    /**
     * 归属的应用类型；空 = 没归类型，门户上垫在所有类型组的后面。
     * 只存 id 不做 JPA 关联 —— 应用和类型各自独立增删改，级联没有意义
     * （删类型时数据库外键 SET NULL 已经把应用放回队尾了）。
     */
    @Column(name = "category_id")
    private Long categoryId;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

    @Column(nullable = false)
    private Boolean enabled = true;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }
}
