package com.zblog.repo;

import com.zblog.domain.Photo;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface PhotoRepository extends JpaRepository<Photo, Long> {

    /** 相册内按 sortOrder 排，相册之间按名字排；同序时新的在前 */
    List<Photo> findAllByOrderByAlbumAscSortOrderAscIdDesc();

    List<Photo> findByAlbumOrderBySortOrderAscIdDesc(String album);
}
