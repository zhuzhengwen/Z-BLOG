package com.zblog.repo;

import com.zblog.domain.Message;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface MessageRepository extends JpaRepository<Message, Long> {

    /** 两人之间的全部消息，按时间正序（聊天记录从上往下） */
    @Query("select m from Message m "
            + "where (m.sender.id = :a and m.recipient.id = :b) "
            + "   or (m.sender.id = :b and m.recipient.id = :a) "
            + "order by m.createdAt asc")
    List<Message> conversation(@Param("a") Long a, @Param("b") Long b);

    /** 某人的总未读，轮询接口用 */
    long countByRecipientIdAndReadAtIsNull(Long recipientId);

    /** 进入某个会话时，把对方发给我的未读一次性标记已读 */
    @Modifying
    @Query("update Message m set m.readAt = :now "
            + "where m.recipient.id = :me and m.sender.id = :peer and m.readAt is null")
    int markRead(@Param("me") Long me, @Param("peer") Long peer, @Param("now") Instant now);

    /**
     * 我参与的全部消息（收发都算），按时间倒序。
     * 会话列表在 Service 里据此折叠成「每个对端最新一条 + 未读数」——
     * 私信量级很小，取全量再内存分组足够，不必写复杂的分组 SQL。
     */
    @Query("select m from Message m "
            + "where m.sender.id = :uid or m.recipient.id = :uid "
            + "order by m.createdAt desc")
    List<Message> involving(@Param("uid") Long uid);
}
