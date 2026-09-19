package com.zblog.api;

import com.zblog.account.AccountService;
import com.zblog.account.PortalSettings;
import com.zblog.account.Roles;
import com.zblog.admin.AppDto;
import com.zblog.admin.AppService;
import com.zblog.admin.MenuDto;
import com.zblog.admin.MenuService;
import com.zblog.admin.PageDto;
import com.zblog.admin.PageService;
import com.zblog.admin.PhotoService;
import com.zblog.admin.ProfileDto;
import com.zblog.admin.ProfileService;
import com.zblog.domain.User;
import com.zblog.repo.LabelRepository;
import com.zblog.repo.PhotoRepository;
import com.zblog.repo.PostRepository;
import com.zblog.repo.UserRepository;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * 前台读取后台配置的公开接口。
 *
 * 与 PostController 分开：那边是文章、评论、标签这些【内容】，
 * 这里是应用、菜单、相册、站长信息这些【站点配置】，两者演化方向不同。
 *
 * 全部只读。「公开」不等于「无差别」：应用图标会按 visibility 过滤，
 * 内容会按空间过滤，两者都在服务端做 —— 交给前端隐藏的东西，
 * 打开 devtools 就看见了。
 */
@RestController
@RequestMapping("/api/site")
public class SiteController {

    private final AppService apps;
    private final com.zblog.admin.AppCategoryService appCategories;
    private final MenuService menus;
    private final PhotoService photos;
    private final com.zblog.admin.MusicService music;
    private final ProfileService profile;
    private final PageService pages;
    private final AccountService accounts;
    private final PortalSettings portal;
    private final UserRepository users;
    private final ContributionService contributions;
    private final PostRepository posts;
    private final PhotoRepository photoRepo;
    private final LabelRepository labelRepo;
    private final com.zblog.admin.AnnouncementService announcements;

    public SiteController(AppService apps, com.zblog.admin.AppCategoryService appCategories, MenuService menus, PhotoService photos,
                          com.zblog.admin.MusicService music,
                          ProfileService profile, PageService pages,
                          AccountService accounts, PortalSettings portal, UserRepository users,
                          ContributionService contributions,
                          PostRepository posts, PhotoRepository photoRepo, LabelRepository labelRepo,
                          com.zblog.admin.AnnouncementService announcements) {
        this.apps = apps;
        this.announcements = announcements;
        this.appCategories = appCategories;
        this.menus = menus;
        this.photos = photos;
        this.music = music;
        this.profile = profile;
        this.pages = pages;
        this.accounts = accounts;
        this.portal = portal;
        this.users = users;
        this.contributions = contributions;
        this.posts = posts;
        this.photoRepo = photoRepo;
        this.labelRepo = labelRepo;
    }

    // ── 门户 ────────────────────────────────────────────────

    /**
     * 门户首页的图标网格。
     *
     * 未登录只拿到 public 的，登录后多出 user 的，站长还能多看到 owner 的 ——
     * 判断在服务端做，隐藏的应用压根不出现在响应体里。
     */
    @GetMapping("/apps")
    public List<AppDto> apps() {
        Optional<User> me = accounts.currentUser();
        return apps.listVisible(me.isPresent(), me.map(u -> Roles.isOwner(Roles.effectiveRole(u))).orElse(false));
    }

    /** 单个应用的配置；前台进入某个应用时读它 */
    @GetMapping("/apps/{appKey}")
    public AppDto app(@PathVariable String appKey) {
        AppDto app = apps.byKey(appKey);
        Optional<User> me = accounts.currentUser();

        boolean owner = me.map(u -> Roles.isOwner(Roles.effectiveRole(u))).orElse(false);
        if (!AppService.canSee(app.getVisibility(), me.isPresent(), owner)) {
            // 看不见的应用一律当作不存在，别把 visibility 的存在本身泄出去
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "应用不存在");
        }
        return app;
    }

    // ── 内容 ────────────────────────────────────────────────

    /** 已发布页面的索引；前台启动时用它判断首页该不该交给搭建器 */
    @GetMapping("/pages")
    public List<PageDto> pages() {
        return pages.listPublished();
    }

    /** 单个页面的完整区块树；未发布的一律 404，前台会退回默认渲染 */
    @GetMapping("/pages/{slug}")
    public PageDto page(@PathVariable String slug) {
        return pages.published(slug)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "页面不存在或未发布"));
    }

    @GetMapping("/menus")
    public List<MenuDto> menus() {
        return menus.listVisible();
    }

    /**
     * 站点公告：还挂着的那条最新的。一条都没有时返回 {"announcement": null} ——
     * 给 null 而不是 404，前台「有就显示、没有就当无事发生」一个分支就够了。
     */
    @GetMapping("/announcement")
    public Map<String, Object> announcement() {
        Map<String, Object> body = new HashMap<String, Object>();
        body.put("announcement", announcements.latest());
        return body;
    }

    /**
     * 相册。u 指定看谁的空间，不传就是站长的。
     *
     * 这里不看当前登录者是谁 —— 「登录后看到自己的」是前端把 u 换成自己，
     * 而不是同一个 URL 对不同人返回不同内容。后者会让缓存和分享链接全部失真。
     */
    @GetMapping("/photos")
    public Map<String, Object> photos(@RequestParam(required = false) String album,
                                      @RequestParam(required = false, name = "u") String space) {
        User owner = resolveSpace(space);

        Map<String, Object> body = new HashMap<String, Object>();
        body.put("items", photos.listInSpace(owner, album));
        body.put("albums", photos.albumsInSpace(owner));
        return body;
    }

    /**
     * 音乐播放器的歌单。u 指定看谁的空间，不传就是站长的 —— 语义同 photos。
     *
     * 只返回已通过审核的歌，外加这个空间「打开即自动播放」的开关。
     * 待审核 / 被驳回的不在这里出现，前台播放器读不到。
     */
    @GetMapping("/music")
    public Map<String, Object> music(@RequestParam(required = false, name = "u") String space) {
        User owner = resolveSpace(space);

        Map<String, Object> body = new HashMap<String, Object>();
        body.put("tracks", music.playlistInSpace(owner));
        body.put("autoplay", music.autoplayInSpace(owner));
        return body;
    }

    /**
     * 空间主人的资料。u 不传就是站长。
     *
     * 以前这里【只会】返回站长：门户是「这个站是谁的」。但注册用户登录后
     * 看到的还是站长的头像、简介和文章数，自己的空间在界面上根本不存在。
     * 现在它跟着 u 走，门户登录后把自己的 login 传进来。
     */
    @GetMapping("/profile")
    public ProfileDto profile(@RequestParam(required = false, name = "u") String space) {
        User viewed = viewedSpace(space);
        return viewed == null ? profile.get() : ProfileDto.of(viewed);
    }

    /**
     * 热力贡献图：一段区间里每天发了多少东西。
     *
     * from/to 都不传就是截至今天的最近 53 周（默认视图）；年份按钮传的是
     * 那一年的头尾两天。响应里带着 years 列表，前端不必再猜哪些年份有内容。
     */
    @GetMapping("/contributions")
    public Map<String, Object> contributions(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false, name = "u") String space) {
        User viewed = viewedSpace(space);
        return viewed == null
                ? contributions.range(from, to, null, false)
                : contributions.range(from, to, viewed.getId(), Boolean.TRUE.equals(viewed.getOwner()));
    }

    /**
     * 一次拿齐，省得前端开好几个请求。
     *
     * 前端拿不到这个接口时会回退到 config.js 里的静态配置，
     * 所以这里挂了也不至于白屏。
     */
    @GetMapping("/config")
    public Map<String, Object> config(@RequestParam(required = false, name = "u") String space) {
        Optional<User> me = accounts.currentUser();
        boolean owner = me.map(u -> Roles.isOwner(Roles.effectiveRole(u))).orElse(false);

        // 看谁的空间：u 指定的人 > 当前登录的人 > 站长。
        //
        // 中间那一档是关键：注册用户登录后，门户展示的应该是【他自己】的
        // 资料和内容。以前这里恒取站长，于是新账号登录进来看到的还是站长的
        // 头像、简介和文章 —— 界面上完全看不出「我的空间」在哪。
        User viewed = viewedSpace(space);

        Map<String, Object> body = new HashMap<String, Object>();
        body.put("apps", apps.listVisible(me.isPresent(), owner));
        // 应用按类型分组展示：apps 各自带 categoryId，这里给全部类型和顺序；
        // 空类型由前端不渲染（有应用才显示，和收藏链接墙同一个取舍）
        body.put("categories", appCategories.listAll());
        body.put("menus", menus.listVisible());
        body.put("profile", viewed == null ? profile.get() : ProfileDto.of(viewed));
        // 当前这一屏是谁的空间，前端据此给博客/相册的链接带上 ?u=
        body.put("space", viewed == null ? "" : viewed.getLogin());
        body.put("albums", photos.albums());
        body.put("pages", pages.listPublished());
        // 门户要靠它决定顶栏显示「登录」还是「我的」
        body.put("me", accounts.me().orElse(null));
        // 登录框要靠它决定显不显示「还没有账号？注册」
        body.put("auth", portal.forPortal());
        // 背景图等外观设置
        body.put("appearance", portal.appearance());
        // 页脚的备案号。前台每个页面都要显示，跟着这一份配置一起下发，
        // 不必为三个字符串再开一次请求
        body.put("beian", portal.beian());
        // 门户上到处要显示的计数：侧栏、页签、应用卡片各要一份。
        // 三个 count 查询远比让前端把文章和照片【整个列表】拉下来数一遍便宜
        body.put("stats", stats(viewed));
        return body;
    }

    /**
     * 门户要显示的几个数：文章、照片、标签。
     *
     * 跟着空间走 —— 一个新注册的账号进来该看到「0 篇文章」，而不是站长的那个数。
     * 标签是全站共用的词表，不分空间。
     */
    private Map<String, Object> stats(User space) {
        Map<String, Object> body = new HashMap<String, Object>();
        body.put("posts", space == null
                ? posts.countByState("open")
                : posts.countByStateAndAuthorId("open", space.getId()));
        body.put("photos", space == null
                ? photoRepo.count()
                : photoRepo.countInSpace(space.getId(), Boolean.TRUE.equals(space.getOwner())));
        body.put("labels", labelRepo.count());
        return body;
    }

    /**
     * 把 ?u=login 解析成空间主人；传空、或这个人没有自己的空间时退回站长。
     *
     * 「没有自己的空间」= 没设过密码。评论作者也在 users 表里，
     * 拿他们的名字当空间应该看到站长的内容，而不是一个空相册。
     */
    private User resolveSpace(String login) {
        if (login == null || login.trim().isEmpty()) {
            return accounts.siteOwner().orElse(null);
        }
        return users.findByLogin(login.trim().toLowerCase(Locale.ROOT))
                .filter(u -> u.getPasswordHash() != null && !u.getPasswordHash().isEmpty())
                .orElseGet(() -> accounts.siteOwner().orElse(null));
    }

    /**
     * 门户这一屏该显示谁的空间：u 指定的人 > 当前登录的人 > 站长。
     *
     * 「当前登录的人」这一档必须有，否则注册用户登录后看到的还是站长的
     * 资料和贡献图。三个入口（config / profile / contributions）走同一个
     * 判断，少了哪一个都会出现「侧栏是我、图是站长的」这种拼接。
     */
    private User viewedSpace(String requested) {
        if (requested != null && !requested.trim().isEmpty()) {
            return resolveSpace(requested);
        }
        return resolveSpace(accounts.currentUser().map(User::getLogin).orElse(null));
    }
}
