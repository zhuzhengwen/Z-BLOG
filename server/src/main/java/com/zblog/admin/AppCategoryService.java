package com.zblog.admin;

import com.zblog.domain.AppCategory;
import com.zblog.repo.AppCategoryRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.stream.Collectors;

/**
 * 应用分类的增删改查。
 *
 * 比菜单还简单：只有名字和顺序，没有指向哪、给谁看这些事。
 * 删除时应用由外键 ON DELETE SET NULL 放回「未分类」，内容无损。
 */
@Service
@Transactional(readOnly = true)
public class AppCategoryService {

    /** 新项排到末尾时的步长，留出间隔方便往中间插 */
    private static final int ORDER_STEP = 10;

    private final AppCategoryRepository cats;

    public AppCategoryService(AppCategoryRepository cats) {
        this.cats = cats;
    }

    public List<AppCategoryDto> listAll() {
        return cats.findAllByOrderBySortOrderAscIdAsc().stream()
                .map(AppCategoryDto::of)
                .collect(Collectors.toList());
    }

    @Transactional
    public AppCategoryDto create(AppCategoryRequest req) {
        validate(req);

        AppCategory cat = new AppCategory();
        apply(cat, req);
        if (req.getSortOrder() == null) {
            cat.setSortOrder(nextOrder());
        }
        return AppCategoryDto.of(cats.save(cat));
    }

    @Transactional
    public AppCategoryDto update(Long id, AppCategoryRequest req) {
        validate(req);

        AppCategory cat = mustFind(id);
        int keep = cat.getSortOrder() == null ? 0 : cat.getSortOrder();
        apply(cat, req);
        if (req.getSortOrder() == null) {
            cat.setSortOrder(keep);
        }
        return AppCategoryDto.of(cats.save(cat));
    }

    /**
     * 删除分类不删应用：apps.category_id 被外键置空，
     * 归在这一组的应用回到「未分类」，门户上垫到最后。
     */
    @Transactional
    public void delete(Long id) {
        cats.delete(mustFind(id));
    }

    /** 按给定的 id 顺序重排；语义同 MenuService#reorder */
    @Transactional
    public List<AppCategoryDto> reorder(List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "没有收到排序");
        }

        int order = ORDER_STEP;
        for (Long id : ids) {
            AppCategory cat = mustFind(id);
            cat.setSortOrder(order);
            cats.save(cat);
            order += ORDER_STEP;
        }
        return listAll();
    }

    // ── 内部 ────────────────────────────────────────────────

    private void apply(AppCategory cat, AppCategoryRequest req) {
        cat.setTitle(req.getTitle().trim());
        if (req.getSortOrder() != null) {
            cat.setSortOrder(req.getSortOrder());
        }
    }

    private void validate(AppCategoryRequest req) {
        if (req == null || !StringUtils.hasText(req.getTitle())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "分类名称不能为空");
        }
        if (req.getTitle().trim().length() > 64) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "分类名称过长");
        }
    }

    private AppCategory mustFind(Long id) {
        return cats.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "分类不存在"));
    }

    private int nextOrder() {
        return cats.findAllByOrderBySortOrderAscIdAsc().stream()
                .map(AppCategory::getSortOrder)
                .filter(java.util.Objects::nonNull)
                .max(Integer::compareTo)
                .orElse(0) + ORDER_STEP;
    }
}
