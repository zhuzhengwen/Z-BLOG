package com.zblog.admin;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zblog.domain.App;
import com.zblog.repo.AppRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.time.Instant;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * 门户应用图标的增删改查。
 *
 * 和 PageService 一样，服务端刻意【不认识】模块类型的配置内容：
 * config 只校验「是不是一个 JSON 对象、大不大」，具体字段由前端 js/modules.js 说了算。
 * 这样加一个新模块类型只改一处，不必前后端各写一遍再对齐。
 */
@Service
@Transactional(readOnly = true)
public class AppService {

    /** 新项排到末尾时的步长，留出间隔方便往中间插 */
    private static final int ORDER_STEP = 10;

    /** 配置再大也就是几十个字段，超出多半是前端出了 bug 在疯狂追加 */
    private static final int MAX_CONFIG_CHARS = 64 * 1024;

    /** appKey 会出现在 URL 里（/a/{appKey}），字符集卡死 */
    private static final Pattern KEY = Pattern.compile("[a-z0-9][a-z0-9-]{0,31}");

    /**
     * 后端认得的模块类型。
     *
     * 后端只用它挡住明显的乱填；每种类型具体长什么样、能配什么字段，
     * 仍然只有前端 js/modules.js 知道。新增类型时两边都要加一行，
     * 这是唯一需要同步改两处的地方。
     */
    private static final Set<String> MODULES = new HashSet<String>(Arrays.asList(
            "blog", "photos", "page", "link", "favlinks"));

    private static final Set<String> VISIBILITIES = new HashSet<String>(Arrays.asList(
            "public", "user", "owner"));

    private final AppRepository apps;
    private final com.zblog.repo.AppCategoryRepository appCategories;
    private final ObjectMapper json;

    public AppService(AppRepository apps, com.zblog.repo.AppCategoryRepository appCategories, ObjectMapper json) {
        this.apps = apps;
        this.appCategories = appCategories;
        this.json = json;
    }

    /** 后台列表：连停用的一起返回 */
    public List<AppDto> listAll() {
        return apps.findAllByOrderBySortOrderAscIdAsc().stream()
                .map(AppDto::of)
                .collect(Collectors.toList());
    }

    /**
     * 门户首页要显示的图标。
     *
     * visibility 在这里过滤而不是交给前端隐藏 —— 前端藏起来的东西
     * 打开 devtools 就看见了，owner 级的应用不该出现在响应体里。
     */
    public List<AppDto> listVisible(boolean loggedIn, boolean owner) {
        return apps.findByEnabledTrueOrderBySortOrderAscIdAsc().stream()
                .filter(a -> canSee(a.getVisibility(), loggedIn, owner))
                .map(AppDto::of)
                .collect(Collectors.toList());
    }

    public static boolean canSee(String visibility, boolean loggedIn, boolean owner) {
        if ("owner".equals(visibility)) return owner;
        if ("user".equals(visibility)) return loggedIn;
        return true;
    }

    public AppDto get(Long id) {
        return AppDto.of(mustFind(id));
    }

    /** 前台按 key 取单个应用的配置，停用的当作不存在 */
    public AppDto byKey(String appKey) {
        App app = apps.findByAppKey(normalizeKey(appKey))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "应用不存在"));
        if (Boolean.FALSE.equals(app.getEnabled())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "应用已停用");
        }
        return AppDto.of(app);
    }

    @Transactional
    public AppDto create(AppRequest req) {
        String key = normalizeKey(req == null ? null : req.getAppKey());
        if (!KEY.matcher(key).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "应用标识只能用小写字母、数字和连字符，且需以字母或数字开头");
        }
        if (apps.existsByAppKey(key)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "这个应用标识已经被占用了");
        }

        App app = new App();
        app.setAppKey(key);
        app.setCreatedAt(Instant.now());
        app.setUpdatedAt(Instant.now());
        apply(app, req);
        if (req.getSortOrder() == null) {
            app.setSortOrder(nextOrder());
        }
        return AppDto.of(apps.save(app));
    }

    /**
     * 更新。appKey 有意不可改 —— 它是 /a/{appKey} 的路由键，
     * 改了等于把别人存的书签和站内所有指向它的链接一起弄断。
     */
    @Transactional
    public AppDto update(Long id, AppRequest req) {
        App app = mustFind(id);
        int keep = app.getSortOrder() == null ? 0 : app.getSortOrder();
        apply(app, req);
        if (req.getSortOrder() == null) {
            app.setSortOrder(keep);
        }
        return AppDto.of(apps.save(app));
    }

    /**
     * 只改 config，不动图标的其他字段。
     *
     * 后台「每个应用一个配置页」走的就是这条 —— 配置面板只认识自己那份 JSON，
     * 让它提交整个 AppRequest 会把没渲染的字段清空。
     */
    @Transactional
    public AppDto updateConfig(Long id, String config) {
        App app = mustFind(id);
        app.setConfig(validConfig(config));
        return AppDto.of(apps.save(app));
    }

    @Transactional
    public void delete(Long id) {
        apps.delete(mustFind(id));
    }

    /** 按给定的 id 顺序重排；没提到的项保持原样排在后面，语义同 MenuService#reorder */
    @Transactional
    public List<AppDto> reorder(List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "没有收到排序");
        }

        int order = ORDER_STEP;
        for (Long id : ids) {
            App app = mustFind(id);
            app.setSortOrder(order);
            apps.save(app);
            order += ORDER_STEP;
        }
        return listAll();
    }

    // ── 内部 ────────────────────────────────────────────────

    private void apply(App app, AppRequest req) {
        if (req == null || !StringUtils.hasText(req.getTitle())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "应用名称不能为空");
        }
        if (req.getTitle().trim().length() > 64) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "应用名称过长");
        }

        String module = req.getModule() == null ? "" : req.getModule().trim();
        if (!MODULES.contains(module)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不认识的模块类型：" + module);
        }

        app.setTitle(req.getTitle().trim());
        app.setModule(module);
        app.setIcon(req.getIcon() == null ? "" : req.getIcon().trim());
        app.setColor(MenuService.normalizeColor(req.getColor()));
        app.setDescription(req.getDescription() == null ? "" : req.getDescription().trim());
        app.setVisibility(VISIBILITIES.contains(req.getVisibility()) ? req.getVisibility() : "public");
        app.setCategoryId(validCategory(req.getCategoryId()));
        app.setEnabled(!Boolean.FALSE.equals(req.getEnabled()));
        if (req.getConfig() != null) {
            app.setConfig(validConfig(req.getConfig()));
        }
        if (req.getSortOrder() != null) {
            app.setSortOrder(req.getSortOrder());
        }
    }

    /** 只保证「是一个 JSON 对象、不过大」；里面有什么字段是前端的事 */
    private String validConfig(String raw) {
        String value = raw == null || raw.trim().isEmpty() ? "{}" : raw.trim();

        if (value.length() > MAX_CONFIG_CHARS) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "配置过大");
        }
        try {
            json.readValue(value, new TypeReference<Map<String, Object>>() {});
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "配置必须是一个 JSON 对象");
        }
        return value;
    }

    private App mustFind(Long id) {
        return apps.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "应用不存在"));
    }

    /**
     * 分类 id 要么没有（未分类）、要么真实存在。
     *
     * 宁可 400 也不静默落到未分类：后台下拉里选不到的 id 传进来
     * 多半是前端出了 bug 或请求被改过，静默吞掉会让站长以为归上了。
     */
    private Long validCategory(Long id) {
        if (id == null) return null;
        if (!appCategories.existsById(id)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "应用分类不存在：" + id);
        }
        return id;
    }

    private int nextOrder() {
        return apps.findAllByOrderBySortOrderAscIdAsc().stream()
                .map(App::getSortOrder)
                .filter(Objects::nonNull)
                .max(Integer::compareTo)
                .orElse(0) + ORDER_STEP;
    }

    private static String normalizeKey(String raw) {
        return raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
    }
}
