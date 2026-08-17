package com.zblog.api;

import com.zblog.admin.MenuDto;
import com.zblog.admin.MenuService;
import com.zblog.admin.PhotoDto;
import com.zblog.admin.PhotoService;
import com.zblog.admin.ProfileDto;
import com.zblog.admin.ProfileService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 前台读取后台配置的公开接口。
 *
 * 与 GithubCompatController 分开：那边是伪装成 GitHub 的兼容层，形状不能改；
 * 这里是本项目自己的东西（菜单、相册、站长信息），GitHub 上没有对应概念。
 *
 * 全部只读、全部公开，隐藏的菜单不会出现在结果里。
 */
@RestController
@RequestMapping("/api/site")
public class SiteController {

    private final MenuService menus;
    private final PhotoService photos;
    private final ProfileService profile;

    public SiteController(MenuService menus, PhotoService photos, ProfileService profile) {
        this.menus = menus;
        this.photos = photos;
        this.profile = profile;
    }

    @GetMapping("/menus")
    public List<MenuDto> menus() {
        return menus.listVisible();
    }

    @GetMapping("/photos")
    public Map<String, Object> photos(@RequestParam(required = false) String album) {
        Map<String, Object> body = new HashMap<>();
        body.put("items", photos.list(album));
        body.put("albums", photos.albums());
        return body;
    }

    @GetMapping("/profile")
    public ProfileDto profile() {
        return profile.get();
    }

    /**
     * 一次拿齐，省得前端开三个请求。
     *
     * 前端拿不到这个接口（比如部署在 GitHub Pages 上，压根没有后端）时
     * 会回退到 config.js 里的静态配置，所以这里不返回也不会白屏。
     */
    @GetMapping("/config")
    public Map<String, Object> config() {
        Map<String, Object> body = new HashMap<>();
        body.put("menus", menus.listVisible());
        body.put("profile", profile.get());
        body.put("albums", photos.albums());
        return body;
    }
}
