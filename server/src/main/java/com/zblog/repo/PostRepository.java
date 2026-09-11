package com.zblog.repo;

import com.zblog.domain.Post;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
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

    /**
     * 朋友圈：一组作者（我的好友）的已发布文章，按发布时间倒序分页。
     * authorIds 为空时 Service 侧不该调用（in () 是非法 SQL），由调用方兜住。
     */
    @Query("select p from Post p where p.state = 'open' and p.author.id in :authorIds "
            + "order by p.createdAt desc")
    List<Post> findMoments(@Param("authorIds") Collection<Long> authorIds, Pageable pageable);

    /** 站长的朋友圈：全站所有人的已发布文章，按时间倒序分页 */
    List<Post> findByStateOrderByCreatedAtDesc(String state, Pageable pageable);

    /** 某人用过的标签名（去重、按名排序）——编辑器只给注册用户推荐自己用过的 */
    @Query("select distinct l.name from Post p join p.labels l "
            + "where p.author.login = :login order by l.name")
    List<String> findLabelNamesByAuthorLogin(@Param("login") String login);

    /**
     * 除了某篇之外，还有没有开启「同步到相册」的文章正文里带着这张图。
     *
     * 清理相册记录时用来兜底：同一张图可能被好几篇文章引用，只要还有一篇
     * 开着的文章在用，照片记录就得留着，否则那篇的相册展示就缺了元数据。
     * 用 locate 而不是 like，避免 URL 里的 %、_ 被当成通配符。
     */
    @Query("select count(p) from Post p where p.id <> :excludeId "
            + "and (p.syncPhotos is null or p.syncPhotos = true) "
            + "and locate(:url, p.body) > 0")
    long countOtherPostsUsing(@Param("excludeId") Long excludeId,
                              @Param("url") String url);

    /**
     * 正文里引用了这张图（url）的文章，按发布早到晚。相册里给「来自文章的配图」
     * 标注文章名/作者时用 —— 取第一篇即可。用 locate 而非 like，避免 URL 里的
     * %、_ 被当成通配符。
     */
    @Query("select p from Post p where locate(:url, p.body) > 0 "
            + "order by p.createdAt asc, p.id asc")
    List<com.zblog.domain.Post> findUsing(@Param("url") String url);
}
