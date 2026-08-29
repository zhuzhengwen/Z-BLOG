package com.zblog.domain;

import javax.persistence.*;
import lombok.Getter;
import lombok.Setter;

/**
 * 应用的类型（对站长呈现的叫法，表名沿用 app_categories）。
 *
 * 门户首页的应用卡片区按类型分组、从上往下排（组内仍按 sortOrder）：
 * 默认的「应用」类型装着博客和相册，站长再自建好友链接、导航链接
 * 这些类型。和 Menu 的界限同 App 类头上的注释：Menu 管博客内部的
 * 栏目，这里管【门户上】应用怎么归堆。
 *
 * 应用通过 apps.category_id 指过来，可空 —— 没归类的应用垫在所有
 * 类型组的后面，所以删一个类型不会让应用消失，只是回到队尾。
 */
@Entity
@Table(name = "app_categories")
@Getter
@Setter
public class AppCategory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 64)
    private String title;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;
}
