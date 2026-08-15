package com.zblog.repo;

import com.zblog.domain.Comment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

public interface CommentRepository extends JpaRepository<Comment, Long> {

    List<Comment> findByPostIdAndApprovedTrueOrderByCreatedAtAsc(Long postId);

    /** 派生的 deleteBy 查询默认不带事务，必须显式标注，否则运行时抛 TransactionRequiredException */
    @Transactional
    void deleteByPostId(Long postId);
}
