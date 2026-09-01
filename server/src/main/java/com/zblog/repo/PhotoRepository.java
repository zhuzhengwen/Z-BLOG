package com.zblog.repo;

import com.zblog.domain.Photo;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface PhotoRepository extends JpaRepository<Photo, Long> {

    /** 某个人空间里的照片数；语义同 findInSpace */
    @Query("select count(p) from Photo p where p.owner.id = :ownerId "
            + "or (:includeUnowned = true and p.owner is null)")
    long countInSpace(@Param("ownerId") Long ownerId,
                      @Param("includeUnowned") boolean includeUnowned);

    /** 照片的上传时刻，和文章一起喂给热力贡献图 */
    @Query("select p.createdAt from Photo p")
    List<Instant> findAllCreatedAt();

    /** 同上，但只取某个人空间里的 */
    @Query("select p.createdAt from Photo p where p.owner.id = :ownerId "
            + "or (:includeUnowned = true and p.owner is null)")
    List<Instant> findCreatedAtInSpace(@Param("ownerId") Long ownerId,
                                       @Param("includeUnowned") boolean includeUnowned);

    /** 相册内按 sortOrder 排，相册之间按名字排；同序时新的在前 */
    List<Photo> findAllByOrderByAlbumAscSortOrderAscIdDesc();

    List<Photo> findByAlbumOrderBySortOrderAscIdDesc(String album);

    /**
     * 某个人空间里的照片。
     *
     * owner_id IS NULL 也算进 includeUnowned=true 的那一次查询 ——
     * V7 之前的照片没有归属，迁移会把它们补成站长的，但如果升级时库里
     * 还没有站长那一行，它们就一直是 NULL。把 NULL 当成站点公共内容
     * 归到站长名下，比让它们凭空消失好。
     */
    @Query("select p from Photo p where p.owner.id = :ownerId "
            + "or (:includeUnowned = true and p.owner is null) "
            + "order by p.album asc, p.sortOrder asc, p.id desc")
    List<Photo> findInSpace(@Param("ownerId") Long ownerId,
                            @Param("includeUnowned") boolean includeUnowned);

    @Query("select p from Photo p where p.album = :album and (p.owner.id = :ownerId "
            + "or (:includeUnowned = true and p.owner is null)) "
            + "order by p.sortOrder asc, p.id desc")
    List<Photo> findInSpaceByAlbum(@Param("ownerId") Long ownerId,
                                   @Param("includeUnowned") boolean includeUnowned,
                                   @Param("album") String album);

    /**
     * 按图片地址反查照片记录。
     *
     * 文章「关掉同步到相册」后的清理靠它：拿正文里提取出的 URL 找出当初
     * 编辑器上传时在 photos 表里建的那批记录。站内上传的 url 是相对地址
     * （/uploads/...），外链是完整 URL，和正文里的写法一致。
     */
    List<Photo> findByUrlIn(java.util.Collection<String> urls);
}
