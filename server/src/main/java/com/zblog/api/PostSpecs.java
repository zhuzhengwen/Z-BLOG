package com.zblog.api;

import com.zblog.domain.Label;
import com.zblog.domain.Menu;
import com.zblog.domain.Post;
import java.util.function.BiFunction;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.Join;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import javax.persistence.criteria.Subquery;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.util.StringUtils;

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
     * 出现在指定菜单下。
     *
     * 并集语义：显式挂在这个菜单，【或者】带有这个菜单绑定的标签。
     * 后者是老行为 —— 菜单本来就是靠标签推导出来的，去掉它会让所有
     * 没手动挂过菜单的老文章一夜之间从导航里消失。
     *
     * kind='link' 的菜单不绑标签，只认显式归属。
     */
    public static Specification<Post> inMenu(Menu menu) {
        Specification<Post> assigned = assignedToMenu((menus, cb) -> cb.equal(menus.get("id"), menu.getId()));
        if ("label".equals(menu.getKind()) && StringUtils.hasText(menu.getTarget())) {
            return assigned.or(hasLabel(menu.getTarget()));
        }
        return assigned;
    }

    public static Specification<Post> inLabelColumn(String target) {
        return assignedToMenu((menus, cb) -> cb.and(
                cb.equal(menus.get("kind"), "label"), cb.equal(menus.get("target"), target)))
                .or(hasLabel(target));
    }

    private static Specification<Post> assignedToMenu(BiFunction<Join<Post, Menu>, CriteriaBuilder, Predicate> match) {
        return (root, query, cb) -> {
            Subquery<Integer> sq = query.subquery(Integer.class);
            Root<Post> sub = sq.from(Post.class);
            Join<Post, Menu> menus = sub.join("menus");
            sq.select(cb.literal(1))
                    .where(cb.equal(sub.get("id"), root.get("id")), match.apply(menus, cb));
            return cb.exists(sq);
        };
    }

    /**
     * 属于某个人的空间。
     *
     * 门户开放注册之后，「谁的博客」这件事第一次有了意义：
     * /repos/{owner}/{repo}/issues 里那个一直被忽略的 owner 段，
     * 现在就是空间的主人。owner 解析不到真实账号时调用方不会加这个条件，
     * 于是老链接（owner 是 GitHub 用户名）仍旧看到全站文章。
     */
    public static Specification<Post> byAuthor(String login) {
        return (root, query, cb) -> cb.equal(root.<com.zblog.domain.User>get("author").get("login"), login);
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
