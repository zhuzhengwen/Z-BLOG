package com.zblog.repo;

import com.zblog.domain.Comment;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

public interface CommentRepository extends JpaRepository<Comment, Long> {

    List<Comment> findByPostIdAndApprovedTrueOrderByCreatedAtAsc(Long postId);

    /**
     * 别人在【我的文章】下的新评论（排除我自己评的），用于通知栏提醒。
     *按时间倒序，配合 Pageable 取最近 N 条。
     */
    @Query("select c from Comment c "
            + "where c.post.author.id = :authorId and c.author.id <> :authorId "
            + "and c.approved = true and c.createdAt > :since "
            + "order by c.createdAt desc")
    List<Comment> findRecentOnAuthorPosts(@Param("authorId") Long authorId,
                                          @Param("since") Instant since,
                                          Pageable pageable);

    /** 派生的 deleteBy 查询默认不带事务，必须显式标注，否则运行时抛 TransactionRequiredException */
    @Transactional
    void deleteByPostId(Long postId);

    /** 一次问一批文章的已审评论数（朋友圈卡片上显示的评论数） */
    @Query("select c.post.id, count(c) from Comment c "
            + "where c.post.id in :postIds and c.approved = true group by c.post.id")
    List<Object[]> countByPostIds(@Param("postIds") Collection<Long> postIds);

    long countByPostIdAndApprovedTrue(Long postId);
}
