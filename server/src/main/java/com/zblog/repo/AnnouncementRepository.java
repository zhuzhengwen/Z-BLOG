package com.zblog.repo;

import com.zblog.domain.Announcement;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface AnnouncementRepository extends JpaRepository<Announcement, Long> {

    /** 后台列表：挂着的和下架的都要，新的在前 */
    List<Announcement> findAllByOrderByCreatedAtDescIdDesc();

    /** 前台要的那一条：还挂着的里面最新的一条 */
    Optional<Announcement> findFirstByActiveTrueOrderByCreatedAtDescIdDesc();
}
