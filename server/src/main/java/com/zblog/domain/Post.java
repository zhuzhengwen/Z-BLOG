package com.zblog.domain;

import javax.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.BatchSize;

import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.Set;

/** 文章 = 原来的一条 GitHub Issue */
@Entity
@Table(name = "posts")
@Getter
@Setter
public class Post {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /**
     * 对应 issue.number。迁移时保留 GitHub 原编号，
     * 这样旧链接 #/post/12 继续有效。
     */
    @Column(nullable = false, unique = true)
    private Integer number;

    @Column(nullable = false, length = 512)
    private String title;

    @Column(nullable = false, columnDefinition = "text")
    private String body = "";

    /** "open" = 已发布，"closed" = 下架/草稿（与 GitHub 语义一致） */
    @Column(nullable = false, length = 16)
    private String state = "open";

    /** 前端只读不写，冗余存一份避免每次 count 联表 */
    @Column(name = "comments_count", nullable = false)
    private Integer commentsCount = 0;

    /** 详情页「在 GitHub 查看」用；自建后填站内地址 */
    @Column(name = "html_url", nullable = false, length = 512)
    private String htmlUrl = "";

    /**
     * 'github' = 由 --migrate 导入，迁移器可覆盖
     * 'local'  = 后台创建或编辑过，迁移器必须绕开
     */
    @Column(nullable = false, length = 16)
    private String source = "github";

    /** Issues 时代没有的能力，先留好字段 */
    @Column(nullable = false)
    private Boolean pinned = false;

    @Column(nullable = false)
    private Integer views = 0;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "author_id", nullable = false)
    private User author;

    /**
     * BatchSize 把「每篇文章一次标签查询」的 N+1 合并成一次 IN 查询。
     * 列表页一次取 10~30 篇，加这一行就够了，不必上 EntityGraph。
     */
    @ManyToMany(fetch = FetchType.LAZY)
    @BatchSize(size = 50)
    @JoinTable(
            name = "post_labels",
            joinColumns = @JoinColumn(name = "post_id"),
            inverseJoinColumns = @JoinColumn(name = "label_id"))
    private Set<Label> labels = new LinkedHashSet<>();

    /**
     * 显式指定「这篇文章出现在哪些菜单下」。
     *
     * 空集不代表哪儿都不出现 —— 前台按并集查：显式挂在该菜单，
     * 或者带有该菜单绑定的标签，两者满足其一即可。详见 PostSpecs#inMenu。
     */
    @ManyToMany(fetch = FetchType.LAZY)
    @BatchSize(size = 50)
    @JoinTable(
            name = "post_menus",
            joinColumns = @JoinColumn(name = "post_id"),
            inverseJoinColumns = @JoinColumn(name = "menu_id"))
    private Set<Menu> menus = new LinkedHashSet<>();

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();
}
