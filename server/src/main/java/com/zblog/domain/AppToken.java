package com.zblog.domain;

import javax.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/**
 * 手机管理 App 的登录令牌。
 *
 * 表里存的是令牌的 SHA-256，不是明文 —— 明文只在签发那一刻返回给客户端，
 * 之后服务端再也拿不到，泄库也无法反推。
 */
@Entity
@Table(name = "app_tokens")
@Getter
@Setter
public class AppToken {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "token_hash", nullable = false, unique = true, length = 64)
    private String tokenHash;

    @Column(nullable = false, length = 64)
    private String login;

    /** 仅用于在"已登录设备"里展示，不参与校验 */
    @Column(nullable = false, length = 128)
    private String device = "";

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "last_used_at")
    private Instant lastUsedAt;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;
}
