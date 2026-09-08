package com.zblog.repo;

import com.zblog.domain.PostLike;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

public interface PostLikeRepository extends JpaRepository<PostLike, Long> {

    /** 别人给【我的文章】的新点赞（排除自赞），用于通知栏提醒，按时间倒序 */
    @Query("select pl from PostLike pl "
            + "where pl.post.author.id = :authorId and pl.user.id <> :authorId "
            + "and pl.createdAt > :since order by pl.createdAt desc")
    List<PostLike> findRecentOnAuthorPosts(@Param("authorId") Long authorId,
                                           @Param("since") Instant since,
                                           Pageable pageable);

    /** 某篇文章的点赞数 —— 卡片上显示的数字 */
    long countByPostId(Long postId);

    /** 我给这篇文章点过赞没？点赞按钮的初始状态 */
    boolean existsByUserIdAndPostId(Long userId, Long postId);

    /** 取消赞 */
    @Modifying
    @Query("delete from PostLike pl where pl.user.id = :userId and pl.post.id = :postId")
    int deleteByUserAndPost(@Param("userId") Long userId, @Param("postId") Long postId);

    /**
     * 一次问一批文章「我点没点赞」（朋友圈列表用）。
     * 返回我点过的那些 post_id，前端拿去比对就知道每张卡的按钮该不该亮。
     */
    @Query("select pl.post.id from PostLike pl "
            + "where pl.user.id = :userId and pl.post.id in :postIds")
    List<Long> findLikedPostIds(@Param("userId") Long userId,
                                @Param("postIds") Collection<Long> postIds);

    /** 一次问一批文章的点赞总数 */
    @Query("select pl.post.id, count(pl) from PostLike pl "
            + "where pl.post.id in :postIds group by pl.post.id")
    List<Object[]> countByPostIds(@Param("postIds") Collection<Long> postIds);

    /**
     * 某篇文章的点赞人列表，按点赞时间倒序（最近的靠前）。
     * 用 fetch join 一次把 user 拿全，出事务就不用再懒加载。
     */
    @Query("select pl from PostLike pl join fetch pl.user "
            + "where pl.post.id = :postId order by pl.createdAt desc")
    List<PostLike> findByPostId(@Param("postId") Long postId);
}
