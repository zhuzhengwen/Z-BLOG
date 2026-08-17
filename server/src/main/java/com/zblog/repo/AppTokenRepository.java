package com.zblog.repo;

import com.zblog.domain.AppToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface AppTokenRepository extends JpaRepository<AppToken, Long> {

    Optional<AppToken> findByTokenHash(String tokenHash);

    void deleteByTokenHash(String tokenHash);

    /** 退出时可一并踢掉该账号的其他设备 */
    void deleteByLogin(String login);

    /** 顺手清理过期令牌，避免表无限增长 */
    @Modifying
    @Query("delete from AppToken t where t.expiresAt < :now")
    int deleteExpired(@Param("now") Instant now);
}
