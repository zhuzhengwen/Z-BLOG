package com.zblog.repo;

import com.zblog.domain.Announcement;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface AnnouncementRepository extends JpaRepository<Announcement, Long> {

    /** 后台列表：挂着的、下架的、过期的都要，新的在前 */
    List<Announcement> findAllByOrderByCreatedAtDescIdDesc();

    /**
     * 前台要的那一条：还挂着、且没过期的里面最新的一条。
     *
     * expires_at 为空表示不设期限，所以它也算「没过期」—— 少了这半个条件，
     * 所有不限期的公告都会被过滤掉，前台一条都不剩。
     */
    @Query("select a from Announcement a where a.active = true "
            + "and (a.expiresAt is null or a.expiresAt > :now) "
            + "order by a.createdAt desc, a.id desc")
    List<Announcement> findLive(@Param("now") Instant now, Pageable pageable);
}
