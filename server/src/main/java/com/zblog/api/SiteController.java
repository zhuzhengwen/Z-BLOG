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
 * 与 GithubCompatController 分开：那边是伪装成 GitHub 的兼容层，形状不能改；
 * 这里是本项目自己的东西（应用、菜单、相册、站长信息），GitHub 上没有对应概念。
 *
 * 全部只读。「公开」不等于「无差别」：应用图标会按 visibility 过滤，
 * 内容会按空间过滤，两者都在服务端做 —— 交给前端隐藏的东西，
 * 打开 devtools 就看见了。
 */
@RestController
@RequestMapping("/api/site")
public class SiteController {

    private final AppService apps;
    private final MenuService menus;
    private final PhotoService photos;
    private final ProfileService profile;
    private final PageService pages;
    private final AccountService accounts;
    private final PortalSettings portal;
    private final UserRepository users;
    private final ContributionService contributions;

    public SiteController(AppService apps, MenuService menus, PhotoService photos,
                          ProfileService profile, PageService pages,
                          AccountService accounts, PortalSettings portal, UserRepository users,
                          ContributionService contributions) {
        this.apps = apps;
        this.menus = menus;
        this.photos = photos;
        this.profile = profile;
        this.pages = pages;
        this.accounts = accounts;
        this.portal = portal;
        this.users = users;
        this.contributions = contributions;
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

    @GetMapping("/profile")
    public ProfileDto profile() {
        return profile.get();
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
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return contributions.range(from, to);
    }

    /**
     * 一次拿齐，省得前端开好几个请求。
     *
     * 前端拿不到这个接口（比如部署在 GitHub Pages 上，压根没有后端）时
     * 会回退到 config.js 里的静态配置，所以这里不返回也不会白屏。
     */
    @GetMapping("/config")
    public Map<String, Object> config() {
        Optional<User> me = accounts.currentUser();
        boolean owner = me.map(u -> Roles.isOwner(Roles.effectiveRole(u))).orElse(false);

        Map<String, Object> body = new HashMap<String, Object>();
        body.put("apps", apps.listVisible(me.isPresent(), owner));
        body.put("menus", menus.listVisible());
        body.put("profile", profile.get());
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
}
