package com.zblog.repo;

import com.zblog.domain.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Long> {

    Optional<User> findByLogin(String login);

    Optional<User> findFirstByOwnerTrue();

    /** 站长的审核列表：待审的排前面，同状态里新注册的在前 */
    List<User> findByStatusOrderByCreatedAtDesc(String status);

    /**
     * 后台「用户」页的主列表。
     *
     * 只要设过密码的行 —— 评论作者也在 users 表里，但他们从没注册过、
     * 也登不了录，混进审核列表只会是噪音。
     */
    List<User> findByPasswordHashIsNotNullOrderByCreatedAtDesc();

    long countByStatus(String status);
}
