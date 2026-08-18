package com.zblog.repo;

import com.zblog.domain.Page;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface PageRepository extends JpaRepository<Page, Long> {

    Optional<Page> findBySlug(String slug);

    Optional<Page> findBySlugAndPublishedTrue(String slug);

    List<Page> findAllByOrderByTitleAsc();

    List<Page> findByPublishedTrueOrderByTitleAsc();
}
