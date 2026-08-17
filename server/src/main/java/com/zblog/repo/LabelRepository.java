package com.zblog.repo;

import com.zblog.domain.Label;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface LabelRepository extends JpaRepository<Label, Long> {

    Optional<Label> findByName(String name);

    List<Label> findAllByOrderByNameAsc();

    /** 后台列表里显示"这个标签下有几篇"，删除前的判断也用它 */
    @Query("select count(p) from Post p join p.labels l where l.id = :id")
    long countPosts(@Param("id") Long id);
}
