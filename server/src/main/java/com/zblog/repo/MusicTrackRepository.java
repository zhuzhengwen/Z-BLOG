package com.zblog.repo;

import com.zblog.domain.MusicTrack;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface MusicTrackRepository extends JpaRepository<MusicTrack, Long> {

    /**
     * 某个空间里【已通过审核】的歌单，供前台播放器读。
     *
     * owner_id IS NULL 也算进 includeUnowned=true 的那一次查询 —— 和 photos 一致，
     * 把无主内容当作站点公共内容归到站长名下。
     */
    @Query("select t from MusicTrack t where t.status = 'approved' and (t.owner.id = :ownerId "
            + "or (:includeUnowned = true and t.owner is null)) "
            + "order by t.sortOrder asc, t.id asc")
    List<MusicTrack> findApprovedInSpace(@Param("ownerId") Long ownerId,
                                         @Param("includeUnowned") boolean includeUnowned);

    /**
     * 某个空间里的全部歌（含 pending/rejected），供本人和站长在后台管理时看。
     */
    @Query("select t from MusicTrack t where t.owner.id = :ownerId "
            + "or (:includeUnowned = true and t.owner is null) "
            + "order by t.sortOrder asc, t.id asc")
    List<MusicTrack> findAllInSpace(@Param("ownerId") Long ownerId,
                                    @Param("includeUnowned") boolean includeUnowned);

    /**
     * 全站所有歌（含各状态、各空间），供站长在后台音乐管理里统一看/管所有人的歌。
     * 按空间（owner）聚拢，无主内容排在最前，空间内按 sortOrder。
     */
    @Query("select t from MusicTrack t "
            + "order by t.owner.id asc nulls first, t.sortOrder asc, t.id asc")
    List<MusicTrack> findAllOrdered();

    /** 全站待审核的投稿，按提交先后排；站长的审核队列读它 */
    @Query("select t from MusicTrack t where t.status = :status order by t.createdAt asc, t.id asc")
    List<MusicTrack> findByStatusOrderByCreatedAt(@Param("status") String status);

    long countByStatus(String status);
}
