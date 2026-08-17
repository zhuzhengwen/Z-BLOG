package com.zblog.domain;

import javax.persistence.*;
import lombok.Getter;
import lombok.Setter;

/**
 * 导航菜单项。
 *
 * kind='label' 时 target 是标签名，前台点了按标签筛文章 —— 这就是原来
 * config.js 里 categories 那一套，只是搬进了数据库。
 * kind='link' 时 target 是 URL，可以指向站内页面（/photos.html）或站外。
 */
@Entity
@Table(name = "menus")
@Getter
@Setter
public class Menu {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 64)
    private String title;

    @Column(nullable = false, length = 16)
    private String kind = "label";

    @Column(nullable = false, length = 255)
    private String target = "";

    @Column(nullable = false, length = 32)
    private String icon = "";

    /** 十六进制且【不带 #】，与 Label#color 同一约定 */
    @Column(nullable = false, length = 8)
    private String color = "64748b";

    @Column(length = 255)
    private String description;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

    @Column(nullable = false)
    private Boolean visible = true;
}
