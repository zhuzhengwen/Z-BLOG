package com.zblog.admin;

import com.zblog.api.PageResult;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 站点内容管理：菜单、标签、相册、个人信息。
 *
 * 和 AdminController（文章）分开是因为两边演化方向不同，
 * 挤在一个类里迟早变成几百行的大杂烩。
 *
 * 鉴权同样由 SecurityConfig 的 /api/admin/** 兜住：
 * 网页后台走 session + CSRF，手机 App 走 Bearer token，接口本身不必关心。
 */
@RestController
@RequestMapping("/api/admin")
public class AdminSiteController {

    private final AppService apps;
    private final AppCategoryService appCategories;
    private final UserAdminService accounts;
    private final com.zblog.account.AccountService currentUser;
    private final com.zblog.account.PortalSettings portal;
    private final MenuService menus;
    private final LabelAdminService labels;
    private final PhotoService photos;
    private final ProfileService profile;
    private final PageService pages;
    private final UploadService uploads;

    public AdminSiteController(AppService apps, AppCategoryService appCategories, UserAdminService accounts,
                               com.zblog.account.AccountService currentUser,
                               com.zblog.account.PortalSettings portal,
                               MenuService menus, LabelAdminService labels, PhotoService photos,
                               ProfileService profile, PageService pages, UploadService uploads) {
        this.apps = apps;
        this.appCategories = appCategories;
        this.accounts = accounts;
        this.currentUser = currentUser;
        this.portal = portal;
        this.menus = menus;
        this.labels = labels;
        this.photos = photos;
        this.profile = profile;
        this.pages = pages;
        this.uploads = uploads;
    }

    // ── 页面 ────────────────────────────────────────────────

    @GetMapping("/pages")
    public List<PageDto> listPages() {
        return pages.listAll();
    }

    @GetMapping("/pages/about")
    public AboutPageContent getAboutPage() {
        return pages.getAbout();
    }

    @PutMapping("/pages/about")
    public AboutPageContent updateAboutPage(@RequestBody AboutPageContent content) {
        return pages.saveAbout(content);
    }

    @GetMapping("/pages/{id}")
    public PageDto getPage(@PathVariable Long id) {
        return pages.get(id);
    }

    @PostMapping("/pages")
    @ResponseStatus(HttpStatus.CREATED)
    public PageDto createPage(@RequestBody PageRequest req) {
        return pages.create(req);
    }

    @PutMapping("/pages/{id}")
    public PageDto updatePage(@PathVariable Long id, @RequestBody PageRequest req) {
        return pages.update(id, req);
    }

    @DeleteMapping("/pages/{id}")
    public Map<String, Object> deletePage(@PathVariable Long id) {
        pages.delete(id);
        return ok();
    }

    // ── 菜单 ────────────────────────────────────────────────

    @GetMapping("/menus")
    public List<MenuDto> listMenus() {
        return menus.listAll();
    }

    @PostMapping("/menus")
    @ResponseStatus(HttpStatus.CREATED)
    public MenuDto createMenu(@RequestBody MenuRequest req) {
        return menus.create(req);
    }

    @PutMapping("/menus/{id}")
    public MenuDto updateMenu(@PathVariable Long id, @RequestBody MenuRequest req) {
        return menus.update(id, req);
    }

    @DeleteMapping("/menus/{id}")
    public Map<String, Object> deleteMenu(@PathVariable Long id) {
        menus.delete(id);
        return ok();
    }

    /** 请求体就是按新顺序排好的 id 数组 */
    @PutMapping("/menus/order")
    public List<MenuDto> reorderMenus(@RequestBody List<Long> ids) {
        return menus.reorder(ids);
    }

    // ── 标签 ────────────────────────────────────────────────

    /** 带颜色、描述和使用数的完整视图；只要名字的话用 GET /labels */
    @GetMapping("/labels/detail")
    public List<AdminLabelDto> listLabels() {
        return labels.list();
    }

    @PostMapping("/labels")
    @ResponseStatus(HttpStatus.CREATED)
    public AdminLabelDto createLabel(@RequestBody LabelRequest req) {
        return labels.create(req, currentUser.requireUser());
    }

    @PutMapping("/labels/{id}")
    public AdminLabelDto updateLabel(@PathVariable Long id, @RequestBody LabelRequest req) {
        return labels.update(id, req, currentUser.requireUser());
    }

    /** force=true 才允许删掉还在被文章使用的标签 */
    @DeleteMapping("/labels/{id}")
    public Map<String, Object> deleteLabel(@PathVariable Long id,
                                           @RequestParam(defaultValue = "false") boolean force) {
        labels.delete(id, force, currentUser.requireUser());
        return ok();
    }

    // ── 相册 ────────────────────────────────────────────────

    @GetMapping("/photos")
    public Map<String, Object> listPhotos(@RequestParam(required = false) String album) {
        Map<String, Object> body = new HashMap<>();
        body.put("items", photos.list(album));
        body.put("albums", photos.albums());
        return body;
    }

    @PostMapping("/photos")
    @ResponseStatus(HttpStatus.CREATED)
    public PhotoDto createPhoto(@RequestBody PhotoRequest req) {
        // 记下上传人 —— 以前这里传的是 null（「不归属任何人」），结果站长自己
        // 传的每张照片在相册管理里都显示成「已注销」
        return photos.create(req, currentUser.requireUser());
    }

    /**
     * 上传即入库：先存盘拿到 URL，再建一条相册记录。
     *
     * 单独开这个口子是为了让手机 App 一步完成 —— 走 /upload 再 POST /photos
     * 也能达到同样效果，但中间断网就会留下一张只在磁盘、不在相册里的孤儿图。
     */
    @PostMapping("/photos/upload")
    @ResponseStatus(HttpStatus.CREATED)
    public PhotoDto uploadPhoto(@RequestParam("file") MultipartFile file,
                                @RequestParam(required = false) String title,
                                @RequestParam(required = false) String album,
                                @RequestParam(required = false) String description,
                                @RequestParam(required = false) String takenAt) {

        PhotoRequest req = new PhotoRequest();
        req.setUrl(uploads.store(file));
        req.setTitle(PhotoService.titleOrFileName(title, file.getOriginalFilename()));
        req.setAlbum(album == null ? "" : album);
        req.setDescription(description == null ? "" : description);
        req.setTakenAt(takenAt);

        return photos.create(req, currentUser.requireUser());
    }

    @PutMapping("/photos/{id}")
    public PhotoDto updatePhoto(@PathVariable Long id, @RequestBody PhotoRequest req) {
        return photos.update(id, req);
    }

    @DeleteMapping("/photos/{id}")
    public Map<String, Object> deletePhoto(@PathVariable Long id) {
        photos.delete(id);
        return ok();
    }

    // ── 个人信息 ────────────────────────────────────────────

    @GetMapping("/profile")
    public ProfileDto getProfile() {
        return profile.get();
    }

    @PutMapping("/profile")
    public ProfileDto updateProfile(@RequestBody ProfileRequest req) {
        return profile.update(req);
    }

    // ── 应用（门户图标） ────────────────────────────────────

    @GetMapping("/apps")
    public List<AppDto> listApps() {
        return apps.listAll();
    }

    @GetMapping("/apps/{id}")
    public AppDto getApp(@PathVariable Long id) {
        return apps.get(id);
    }

    @PostMapping("/apps")
    @ResponseStatus(HttpStatus.CREATED)
    public AppDto createApp(@RequestBody AppRequest req) {
        return apps.create(req);
    }

    @PutMapping("/apps/{id}")
    public AppDto updateApp(@PathVariable Long id, @RequestBody AppRequest req) {
        return apps.update(id, req);
    }

    /**
     * 单独改某个应用的配置。
     *
     * 「每个菜单的配置是分开的」落到接口上就是这一条：后台为每个应用渲染
     * 一个只属于它自己的面板，面板提交的就是这份 JSON，不会碰到图标、
     * 排序这些同表但不同事的字段。
     */
    @PutMapping("/apps/{id}/config")
    public AppDto updateAppConfig(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        Object config = body.get("config");
        return apps.updateConfig(id, config == null ? null : String.valueOf(config));
    }

    @PostMapping("/apps/reorder")
    public List<AppDto> reorderApps(@RequestBody List<Long> ids) {
        return apps.reorder(ids);
    }

    @DeleteMapping("/apps/{id}")
    public Map<String, Object> deleteApp(@PathVariable Long id) {
        apps.delete(id);
        return ok();
    }

    // ── 应用类型（站点级） ──────────────────────────────────

    /** 门户首页的应用按这些类型分组展示；返回值带应用数，供后台列表用 */
    @GetMapping("/app-categories")
    public Map<String, Object> listAppCategories() {
        List<AppCategoryDto> cats = appCategories.listAll();
        Map<Long, Long> counts = apps.listAll().stream()
                .filter(a -> a.getCategoryId() != null)
                .collect(java.util.stream.Collectors.groupingBy(AppDto::getCategoryId, java.util.stream.Collectors.counting()));

        List<Map<String, Object>> items = new java.util.ArrayList<>();
        for (AppCategoryDto c : cats) {
            Map<String, Object> row = new HashMap<>();
            row.put("id", c.getId());
            row.put("title", c.getTitle());
            row.put("sortOrder", c.getSortOrder());
            row.put("appCount", counts.getOrDefault(c.getId(), 0L));
            items.add(row);
        }
        Map<String, Object> body = new HashMap<>();
        body.put("items", items);
        body.put("uncategorized", apps.listAll().stream().filter(a -> a.getCategoryId() == null).count());
        return body;
    }

    @PostMapping("/app-categories")
    @ResponseStatus(HttpStatus.CREATED)
    public AppCategoryDto createAppCategory(@RequestBody AppCategoryRequest req) {
        return appCategories.create(req);
    }

    @PutMapping("/app-categories/{id}")
    public AppCategoryDto updateAppCategory(@PathVariable Long id, @RequestBody AppCategoryRequest req) {
        return appCategories.update(id, req);
    }

    /** 删除类型不删应用：归在这一组的应用门户上垫到最后 */
    @DeleteMapping("/app-categories/{id}")
    public Map<String, Object> deleteAppCategory(@PathVariable Long id) {
        appCategories.delete(id);
        return ok();
    }

    /** 请求体就是按新顺序排好的 id 数组 */
    @PutMapping("/app-categories/order")
    public List<AppCategoryDto> reorderAppCategories(@RequestBody List<Long> ids) {
        return appCategories.reorder(ids);
    }

    // ── 登录与注册（站点级） ────────────────────────────────

    @GetMapping("/portal-auth")
    public Map<String, Object> getPortalAuth() {
        return portal.forPortal();
    }

    /**
     * 开不开放注册、注册页提示语。
     *
     * 这两项 V9 之前挂在「我的」那个应用上。账号是全站的，换个应用不会换一批
     * 用户，放在应用底下会让人以为停用那个应用就等于关掉了注册。
     */
    @PutMapping("/portal-auth")
    public Map<String, Object> updatePortalAuth(@RequestBody Map<String, Object> body) {
        Object notice = body.get("notice");
        return portal.update(
                bool(body.get("allowRegister")),
                notice == null ? null : String.valueOf(notice));
    }

    @GetMapping("/portal-appearance")
    public Map<String, Object> getPortalAppearance() {
        return portal.appearance();
    }

    /** 门户背景图与压暗强度 */
    @PutMapping("/portal-appearance")
    public Map<String, Object> updatePortalAppearance(@RequestBody Map<String, Object> body) {
        Object image = body.get("bgImage");
        return portal.updateAppearance(
                image == null ? null : String.valueOf(image),
                intOrBadRequest(body.get("bgDim"), "bgDim"));
    }

    // ── 备案信息（站点级） ──────────────────────────────────

    @GetMapping("/beian")
    public Map<String, Object> getBeian() {
        return portal.beian();
    }

    /** ICP 号、公安备案号、公安备案编号；三项都可以单独留空 */
    @PutMapping("/beian")
    public Map<String, Object> updateBeian(@RequestBody Map<String, Object> body) {
        return portal.updateBeian(
                str(body.get("icp")), str(body.get("police")), str(body.get("policeCode")));
    }

    /** null 传下去表示「这次不改这一项」，所以不能一律 String.valueOf */
    private static String str(Object v) {
        return v == null ? null : String.valueOf(v);
    }

    /**
     * 严格的布尔解析。
     *
     * 不用 Boolean.valueOf：它把任何不是 "true" 的东西都当成 false，
     * 于是一个拼错的 "ture" 会【静默地】把注册关掉，站长在界面上看到开关
     * 自己弹了回去，却没有任何报错可查。宁可 400。
     */
    private static Boolean bool(Object v) {
        if (v == null) return null;
        if (v instanceof Boolean) return (Boolean) v;

        String s = String.valueOf(v).trim();
        if ("true".equalsIgnoreCase(s)) return Boolean.TRUE;
        if ("false".equalsIgnoreCase(s)) return Boolean.FALSE;
        throw new org.springframework.web.server.ResponseStatusException(
                HttpStatus.BAD_REQUEST, "allowRegister 只能是 true 或 false，收到：" + s);
    }

    /** 同理：解析不了就回 400 说清楚是哪个字段，而不是让 NumberFormatException 冒成 500 */
    private static Integer intOrBadRequest(Object v, String field) {
        if (v == null) return null;
        if (v instanceof Number) return ((Number) v).intValue();
        try {
            return Integer.valueOf(String.valueOf(v).trim());
        } catch (NumberFormatException e) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.BAD_REQUEST, field + " 得是整数，收到：" + v);
        }
    }

    // ── 用户审核 ────────────────────────────────────────────

    @GetMapping("/users")
    public Map<String, Object> listUsers(@RequestParam(required = false) String q,
                                         @RequestParam(required = false) String status,
                                         @RequestParam(defaultValue = "1") int page,
                                         @RequestParam(name = "per_page", defaultValue = "20") int perPage) {
        PageResult<AdminUserDto> result = accounts.list(q, status, page, perPage);
        Map<String, Object> body = new HashMap<String, Object>();
        body.put("items", result.getItems());
        body.put("total", result.getTotal());
        body.put("pending", accounts.pendingCount());
        return body;
    }

    /** 站长手动新建账号 */
    @PostMapping("/users")
    @ResponseStatus(HttpStatus.CREATED)
    public AdminUserDto createUser(@RequestBody CreateUserRequest req) {
        return accounts.create(req.getLogin(), req.getPassword(), req.getName(), req.getStatus());
    }

    @PostMapping("/users/{id}/approve")
    public AdminUserDto approveUser(@PathVariable Long id) {
        return accounts.approve(id);
    }

    @PostMapping("/users/{id}/reject")
    public AdminUserDto rejectUser(@PathVariable Long id) {
        return accounts.reject(id);
    }

    // ── 工具 ────────────────────────────────────────────────

    private static Map<String, Object> ok() {
        return Collections.singletonMap("ok", Boolean.TRUE);
    }

    /** 站长手动新建用户的请求体 */
    public static class CreateUserRequest {
        private String login;
        private String password;
        private String name;
        /** active（默认，建了就能用）或 pending（建成待审） */
        private String status;

        public String getLogin()          { return login; }
        public void setLogin(String v)    { this.login = v; }
        public String getPassword()       { return password; }
        public void setPassword(String v) { this.password = v; }
        public String getName()           { return name; }
        public void setName(String v)     { this.name = v; }
        public String getStatus()         { return status; }
        public void setStatus(String v)   { this.status = v; }
    }
}
