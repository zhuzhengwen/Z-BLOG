package com.zblog.domain;

import javax.persistence.*;
import lombok.Getter;
import lombok.Setter;

/** 标签：既是分类（article/image/think...）也是普通 tag */
@Entity
@Table(name = "labels")
@Getter
@Setter
public class Label {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 64)
    private String name;

    /** 十六进制且【不带 #】—— 前端 render.js:306 会自己拼 "#" */
    @Column(nullable = false, length = 8)
    private String color = "64748b";

    @Column(length = 255)
    private String description;

    /**
     * 创建者。标签是全站共用词表（谁都能用、能「填了就建」），owner 只界定
     * 「谁能改名/改色/改描述、谁能删」：创建者本人与站长可改，别人只能用不能改。
     * NULL = 无主（历史标签或创建者已注销），归站长管。
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "owner_id")
    private User owner;
}
