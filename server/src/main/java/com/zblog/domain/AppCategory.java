package com.zblog.domain;

import javax.persistence.*;
import lombok.Getter;
import lombok.Setter;

/**
 * 应用的分类。
 *
 * 门户首页的应用卡片区按分类分组、从上往下排（组内仍按 sortOrder）。
 * 和 Menu 的界限同 App 类头上的注释：Menu 管博客内部的栏目，
 * 这里管【门户上】应用怎么归堆。
 *
 * 应用通过 apps.category_id 指过来，可空 —— 没归类的应用垫在所有
 * 分类组的后面，所以删一个分类不会让应用消失，只是回到「未分类」。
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
