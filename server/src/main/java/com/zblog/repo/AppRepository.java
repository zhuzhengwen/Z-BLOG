package com.zblog.repo;

import com.zblog.domain.App;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface AppRepository extends JpaRepository<App, Long> {

    List<App> findAllByOrderBySortOrderAscIdAsc();

    List<App> findByEnabledTrueOrderBySortOrderAscIdAsc();

    Optional<App> findByAppKey(String appKey);

    boolean existsByAppKey(String appKey);
}
