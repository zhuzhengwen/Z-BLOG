package com.zblog.domain;

import jakarta.persistence.*;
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
}
