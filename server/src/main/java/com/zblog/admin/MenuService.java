package com.zblog.admin;

import com.zblog.domain.Menu;
import com.zblog.repo.MenuRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

/** 导航菜单的增删改查 */
@Service
@Transactional(readOnly = true)
public class MenuService {

    /** 新项排到末尾时的步长，留出间隔方便往中间插 */
    private static final int ORDER_STEP = 10;

    private final MenuRepository menus;

    public MenuService(MenuRepository menus) {
        this.menus = menus;
    }

    /** 后台列表：连隐藏的一起返回 */
    public List<MenuDto> listAll() {
        return menus.findAllByOrderBySortOrderAscIdAsc().stream()
                .map(MenuDto::of)
                .collect(Collectors.toList());
    }

    /** 前台用：只给可见的 */
    public List<MenuDto> listVisible() {
        return menus.findByVisibleTrueOrderBySortOrderAscIdAsc().stream()
                .map(MenuDto::of)
                .collect(Collectors.toList());
    }

    @Transactional
    public MenuDto create(MenuRequest req) {
        validate(req);

        Menu menu = new Menu();
        apply(menu, req);
        if (req.getSortOrder() == null) {
            menu.setSortOrder(nextOrder());
        }
        return MenuDto.of(menus.save(menu));
    }

    @Transactional
    public MenuDto update(Long id, MenuRequest req) {
        validate(req);

        Menu menu = mustFind(id);
        int keep = menu.getSortOrder() == null ? 0 : menu.getSortOrder();
        apply(menu, req);
        if (req.getSortOrder() == null) {
            menu.setSortOrder(keep);
        }
        return MenuDto.of(menus.save(menu));
    }

    @Transactional
    public void delete(Long id) {
        menus.delete(mustFind(id));
    }

    /**
     * 按给定的 id 顺序重排。
     *
     * 传进来的 id 依次拿 10、20、30…，没提到的项保持原样排在后面 ——
     * 前端只需要把当前这一屏的顺序发过来，不必凑齐全表。
     */
    @Transactional
    public List<MenuDto> reorder(List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "没有收到排序");
        }

        int order = ORDER_STEP;
        for (Long id : ids) {
            Menu menu = mustFind(id);
            menu.setSortOrder(order);
            menus.save(menu);
            order += ORDER_STEP;
        }
        return listAll();
    }

    // ── 内部 ────────────────────────────────────────────────

    private void apply(Menu menu, MenuRequest req) {
        menu.setTitle(req.getTitle().trim());
        menu.setKind(kindOf(req.getKind()));
        menu.setTarget(req.getTarget() == null ? "" : req.getTarget().trim());
        menu.setIcon(req.getIcon() == null ? "" : req.getIcon().trim());
        menu.setColor(normalizeColor(req.getColor()));
        menu.setDescription(req.getDescription() == null ? "" : req.getDescription().trim());
        menu.setVisible(!Boolean.FALSE.equals(req.getVisible()));
        if (req.getSortOrder() != null) {
            menu.setSortOrder(req.getSortOrder());
        }
    }

    private void validate(MenuRequest req) {
        if (req == null || !StringUtils.hasText(req.getTitle())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "菜单名称不能为空");
        }
        if (req.getTitle().trim().length() > 64) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "菜单名称过长");
        }
        if (!StringUtils.hasText(req.getTarget())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, targetHint(req.getKind()));
        }
        if (req.getTarget().trim().length() > 255) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "目标过长");
        }
    }

    /**
     * 菜单指向什么：
     *   label —— 一个标签名，点开筛该标签下的文章（也是默认）
     *   link  —— 一个 URL，站内站外都行
     *   page  —— 一个搭建页面的 slug，前台走 #/p/{slug}
     */
    private static String kindOf(String raw) {
        if ("link".equals(raw)) return "link";
        if ("page".equals(raw)) return "page";
        return "label";
    }

    private static String targetHint(String kind) {
        if ("link".equals(kind)) return "链接地址不能为空";
        if ("page".equals(kind)) return "请选择要打开的页面";
        return "请填写对应的标签名";
    }

    private Menu mustFind(Long id) {
        return menus.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "菜单不存在"));
    }

    private int nextOrder() {
        return menus.findAllByOrderBySortOrderAscIdAsc().stream()
                .map(Menu::getSortOrder)
                .filter(java.util.Objects::nonNull)
                .max(Integer::compareTo)
                .orElse(0) + ORDER_STEP;
    }

    /**
     * 统一成不带 # 的六位十六进制。
     *
     * 前端 render.js 拿到色值会自己拼 "#"，这里要是放进 "#2563eb"
     * 就会渲染出 "##2563eb" —— 整条颜色链路都靠这个约定。
     */
    static String normalizeColor(String raw) {
        String v = raw == null ? "" : raw.trim();
        if (v.startsWith("#")) v = v.substring(1);
        v = v.toLowerCase(Locale.ROOT);

        if (v.matches("[0-9a-f]{3}")) {
            // 三位缩写展开成六位，省得前端各自处理
            v = "" + v.charAt(0) + v.charAt(0) + v.charAt(1) + v.charAt(1) + v.charAt(2) + v.charAt(2);
        }
        return v.matches("[0-9a-f]{6}") ? v : "64748b";
    }
}
