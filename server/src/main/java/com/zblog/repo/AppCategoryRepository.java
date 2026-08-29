package com.zblog.repo;

import com.zblog.domain.AppCategory;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AppCategoryRepository extends JpaRepository<AppCategory, Long> {

    List<AppCategory> findAllByOrderBySortOrderAscIdAsc();
}
