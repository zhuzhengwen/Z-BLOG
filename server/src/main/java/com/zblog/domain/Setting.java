package com.zblog.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/**
 * 键值配置：存原来靠 /repos/:owner/:repo 拿的仓库统计
 * (stargazers_count / forks_count / description ...)
 */
@Entity
@Table(name = "settings")
@Getter
@Setter
public class Setting {

    // 列名不用 key / value：这俩在部分数据库里是保留字，加引号很烦
    @Id
    @Column(name = "setting_key", length = 64)
    private String key;

    @Column(name = "setting_value", nullable = false, columnDefinition = "text")
    private String value = "";

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }
}
