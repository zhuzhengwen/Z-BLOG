package com.zblog.repo;

import com.zblog.domain.Comment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.List;

public interface CommentRepository extends JpaRepository<Comment, Long> {

    List<Comment> findByPostIdAndApprovedTrueOrderByCreatedAtAsc(Long postId);

    /** 派生的 deleteBy 查询默认不带事务，必须显式标注，否则运行时抛 TransactionRequiredException */
    @Transactional
    void deleteByPostId(Long postId);

    /** 一次问一批文章的已审评论数（朋友圈卡片上显示的评论数） */
    @Query("select c.post.id, count(c) from Comment c "
            + "where c.post.id in :postIds and c.approved = true group by c.post.id")
    List<Object[]> countByPostIds(@Param("postIds") Collection<Long> postIds);

    long countByPostIdAndApprovedTrue(Long postId);
}
