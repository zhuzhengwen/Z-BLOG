package com.zblog.repo;

import com.zblog.domain.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Long>, JpaSpecificationExecutor<User> {

    Optional<User> findByLogin(String login);

    Optional<User> findFirstByOwnerTrue();

    /** 站长的审核列表：待审的排前面，同状态里新注册的在前 */
    List<User> findByStatusOrderByCreatedAtDesc(String status);

    long countByStatus(String status);

    /**
     * 上报活跃时间。单条 UPDATE、不经 @PreUpdate（不动 updated_at），比 save 整行便宜。
     * 只在「从没报过 或 上次报的已早于 before」时才写，天然给高频轮询做节流。
     */
    @Transactional
    @Modifying(clearAutomatically = true)
    @Query("update User u set u.lastSeenAt = :now where u.id = :id "
            + "and (u.lastSeenAt is null or u.lastSeenAt < :before)")
    int touchLastSeen(@Param("id") Long id, @Param("now") Instant now, @Param("before") Instant before);
}
