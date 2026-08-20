package com.zblog.repo;

import com.zblog.domain.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.List;
import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Long>, JpaSpecificationExecutor<User> {

    Optional<User> findByLogin(String login);

    Optional<User> findFirstByOwnerTrue();

    /** 站长的审核列表：待审的排前面，同状态里新注册的在前 */
    List<User> findByStatusOrderByCreatedAtDesc(String status);

    long countByStatus(String status);
}
