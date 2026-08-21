package com.zblog.repo;

import com.zblog.domain.Post;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface PostRepository extends JpaRepository<Post, Long>, JpaSpecificationExecutor<Post> {

    Optional<Post> findByNumber(Integer number);

    boolean existsByNumber(Integer number);

    /** 取当前最大编号，用于给后台新建的文章分配 number */
    Optional<Post> findTopByOrderByNumberDesc();

    /**
     * 已发布文章的发布时刻，热力贡献图按天累加用。
     *
     * 只取这一列而不是整行：贡献图不需要标题正文和标签，捞回整个实体
     * 会把 author 和几个 lazy 集合一起拖进 session，白花几倍的钱。
     */
    @Query("select p.createdAt from Post p where p.state = 'open'")
    List<Instant> findPublishedCreatedAt();

    /** 同上，但只取某个人写的 —— 贡献图跟着空间走 */
    @Query("select p.createdAt from Post p where p.state = 'open' and p.author.id = :authorId")
    List<Instant> findPublishedCreatedAtByAuthor(@Param("authorId") Long authorId);

    /** 门户侧栏和页签上的「N 篇文章」 */
    long countByState(String state);

    /** 同上，但只数某个人空间里的 */
    long countByStateAndAuthorId(String state, Long authorId);
}
