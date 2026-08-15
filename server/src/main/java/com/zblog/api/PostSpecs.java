package com.zblog.api;

import com.zblog.domain.Label;
import com.zblog.domain.Post;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import org.springframework.data.jpa.domain.Specification;

/** 动态查询条件。用 Specification 而不是拼 JPQL，是为了能和分页/计数查询正确组合。 */
public final class PostSpecs {

    private PostSpecs() {
    }

    public static Specification<Post> hasState(String state) {
        return (root, query, cb) -> cb.equal(root.get("state"), state);
    }

    /**
     * 含有指定标签。
     * 每个标签生成一个 exists 子查询，多个标签叠加即「同时含有」，与 GitHub 语义一致。
     * 不用 join + group by having 是因为那种写法和 Pageable 的 count 查询会打架。
     */
    public static Specification<Post> hasLabel(String name) {
        return (root, query, cb) -> {
            Subquery<Integer> sq = query.subquery(Integer.class);
            Root<Post> sub = sq.from(Post.class);
            Join<Post, Label> labels = sub.join("labels");
            sq.select(cb.literal(1))
                    .where(cb.equal(sub.get("id"), root.get("id")),
                           cb.equal(labels.get("name"), name));
            return cb.exists(sq);
        };
    }

    /**
     * 标题或正文包含关键词。
     * PostgreSQL 的 LIKE 是大小写敏感的，所以两边都 lower() 之后再比
     * （这点和 MySQL 不同，MySQL 靠列排序规则天然不敏感）。
     */
    public static Specification<Post> textMatches(String text) {
        return (root, query, cb) -> {
            String pattern = "%" + text.toLowerCase() + "%";
            return cb.or(
                    cb.like(cb.lower(root.get("title")), pattern),
                    cb.like(cb.lower(root.get("body")), pattern));
        };
    }
}
