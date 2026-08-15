package com.zblog.repo;

import com.zblog.domain.Post;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.Optional;

public interface PostRepository extends JpaRepository<Post, Long>, JpaSpecificationExecutor<Post> {

    Optional<Post> findByNumber(Integer number);

    boolean existsByNumber(Integer number);

    /** 取当前最大编号，用于给后台新建的文章分配 number */
    Optional<Post> findTopByOrderByNumberDesc();
}
