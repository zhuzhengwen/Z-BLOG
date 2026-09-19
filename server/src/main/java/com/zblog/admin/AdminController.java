package com.zblog.admin;

import com.zblog.api.PageResult;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 后台管理接口。
 *
 * 整个 /api/admin/** 由 SecurityConfig 要求已登录，
 * 例外只有 login 和 csrf 两个。
 */
@RestController
@RequestMapping("/api/admin")
public class AdminController {

    private final AdminService service;
    private final UploadService uploads;
    private final PhotoService photos;
    private final com.zblog.account.AccountService accounts;

    public AdminController(AdminService service, UploadService uploads,
                           PhotoService photos,
                           com.zblog.account.AccountService accounts) {
        this.service = service;
        this.uploads = uploads;
        this.photos = photos;
        this.accounts = accounts;
    }

    /**
     * 当前登录者。前端拿它判断是否已登录，也拿它渲染顶栏的头像和昵称。
     *
     * 复用 AccountService.me()（返回 login/name/avatarUrl/owner），不自己
     * 从 Authentication 里只掏一个 login —— 那样顶栏就永远只有用户名没有头像。
     * 万一账号行刚好被删了 me() 会是空，此时退回 Authentication 的名字兜底。
     */
    @GetMapping("/me")
    public Map<String, Object> me(Authentication authn) {
        return accounts.me()
                .<Map<String, Object>>map(dto -> {
                    Map<String, Object> body = new HashMap<>();
                    body.put("login", dto.getLogin());
                    body.put("name", dto.getName());
                    body.put("avatarUrl", dto.getAvatarUrl());
                    body.put("owner", dto.isOwner());
                    return body;
                })
                .orElseGet(() -> Collections.singletonMap("login", authn.getName()));
    }

    /** 仅用于触发 CSRF cookie 下发，登录前调用 */
    @GetMapping("/csrf")
    public Map<String, Object> csrf() {
        return Collections.singletonMap("ok", true);
    }

    // ── 文章 ────────────────────────────────────────────────

    @GetMapping("/posts")
    public Map<String, Object> list(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String state,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(name = "per_page", defaultValue = "20") int perPage) {

        PageResult<AdminPostDto> result = service.list(q, state, page, perPage);

        Map<String, Object> body = new HashMap<>();
        body.put("total", result.getTotal());
        body.put("items", result.getItems());
        return body;
    }

    @GetMapping("/posts/{number}")
    public AdminPostDto get(@PathVariable int number) {
        return service.get(number);
    }

    @PostMapping("/posts")
    @ResponseStatus(HttpStatus.CREATED)
    public AdminPostDto create(@RequestBody AdminPostRequest req) {
        return service.create(req);
    }

    @PutMapping("/posts/{number}")
    public AdminPostDto update(@PathVariable int number, @RequestBody AdminPostRequest req) {
        return service.update(number, req);
    }

    @DeleteMapping("/posts/{number}")
    public Map<String, Object> delete(@PathVariable int number) {
        service.delete(number);
        return Collections.singletonMap("ok", true);
    }

    // ── 标签 ────────────────────────────────────────────────

    @GetMapping("/labels")
    public List<String> labels() {
        return service.allLabelNames();
    }

    // ── 图片上传 ────────────────────────────────────────────

    /**
     * 编辑器插图上传。
     *
     * addToAlbum 默认 false —— 上传的图片默认【不】进相册，避免文章配图、头像、
     * 背景等把相册墙搅乱。要让某篇文章的配图同步进相册，前端显式传 addToAlbum=true
     * （编辑器里的「图片同步到相册」开关）。
     */
    @PostMapping("/upload")
    public Map<String, Object> upload(
            @RequestParam("file") org.springframework.web.multipart.MultipartFile file,
            @RequestParam(defaultValue = "false") boolean addToAlbum) {
        String url = uploads.store(file);

        if (addToAlbum) {
            PhotoRequest req = new PhotoRequest();
            req.setUrl(url);
            // 原始文件名去扩展名当标题，和相册上传一个口径：存盘名是 UUID，
            // 不给标题的话图片管理里就是一片「未命名」
            req.setTitle(PhotoService.titleOrFileName(null, file.getOriginalFilename()));
            photos.create(req);
        }

        Map<String, Object> body = new HashMap<>();
        body.put("url", url);
        // 方便前端直接插进 Markdown
        body.put("markdown", "![](" + url + ")");
        return body;
    }
}
