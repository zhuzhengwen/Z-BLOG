package com.zblog.repo;

import com.zblog.domain.Friendship;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface FriendshipRepository extends JpaRepository<Friendship, Long> {

    /**
     * 两个人之间的关系（任意方向）。加好友前先查它：
     * 已经是好友 / 我已发过请求 / 对方已发过请求，三种都不该再插一条。
     */
    @Query("select f from Friendship f "
            + "where (f.requester.id = :a and f.addressee.id = :b) "
            + "   or (f.requester.id = :b and f.addressee.id = :a)")
    Optional<Friendship> findBetween(@Param("a") Long a, @Param("b") Long b);

    /** 我收到的、还没处理的好友请求（别人发给我的 pending） */
    List<Friendship> findByAddresseeIdAndStatusOrderByCreatedAtDesc(Long addresseeId, String status);

    /** 我的全部好友边（accepted，两个方向都算），按最近更新排 */
    @Query("select f from Friendship f "
            + "where f.status = 'accepted' and (f.requester.id = :uid or f.addressee.id = :uid) "
            + "order by f.updatedAt desc")
    List<Friendship> findAcceptedOf(@Param("uid") Long uid);
}
