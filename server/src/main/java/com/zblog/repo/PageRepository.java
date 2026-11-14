package com.zblog.repo;

import com.zblog.domain.Page;
import javax.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;

public interface PageRepository extends JpaRepository<Page, Long> {

    Optional<Page> findBySlug(String slug);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Page p where p.slug = 'about'")
    Optional<Page> lockAbout();

    Optional<Page> findBySlugAndPublishedTrue(String slug);

    List<Page> findAllByOrderByTitleAsc();

    List<Page> findByPublishedTrueOrderByTitleAsc();
}
