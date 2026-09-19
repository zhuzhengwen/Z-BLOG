package com.zblog.account;

import com.zblog.admin.AdminLabelDto;
import com.zblog.admin.AdminPostDto;
import com.zblog.admin.AdminPostRequest;
import com.zblog.admin.AdminService;
import com.zblog.admin.LabelAdminService;
import com.zblog.admin.LabelRequest;
import com.zblog.admin.PhotoDto;
import com.zblog.admin.PhotoRequest;
import com.zblog.admin.PhotoService;
import com.zblog.admin.MusicDto;
import com.zblog.admin.MusicRequest;
import com.zblog.admin.MusicService;
import com.zblog.admin.ProfileDto;
import com.zblog.admin.UploadService;
import com.zblog.api.PageResult;
import com.zblog.domain.User;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 登录用户管理【自己空间里】的内容。
 *
 * 和 /api/admin/** 的关系：那边是站长的全站视角，能看能改所有人的东西；
 * 这边每个方法都把当前登录者的身份传进 Service，越权在 Service 层挡掉，
 * 而不是靠这里少查一点。站长自己也走这条路管自己的内容 —— 他同样有 ROLE_USER。
 *
 * 鉴权由 SecurityConfig 的 /api/me/** hasRole('USER') 兜住。
 */
@RestController
@RequestMapping("/api/me")
public class MeController {

    private final AccountService accounts;
    private final AdminService posts;
    private final PhotoService photos;
    private final MusicService music;
    private final LabelAdminService labels;
    private final UploadService uploads;

    public MeController(AccountService accounts, AdminService posts, PhotoService photos,
                        MusicService music, LabelAdminService labels, UploadService uploads) {
        this.accounts = accounts;
        this.posts = posts;
        this.photos = photos;
        this.music = music;
        this.labels = labels;
        this.uploads = uploads;
    }

    // ── 我的资料 ────────────────────────────────────────────
    //
    // 站长在网页后台改资料走 /api/admin/profile，那套字段更全；这里是给 App
    // 「我的」用的自助版：任何登录用户都能改自己的名字/头像/简介/网站/所在地。

    @GetMapping("/profile")
    public ProfileDto profile() {
        return ProfileDto.of(accounts.requireUser());
    }

    @PutMapping("/profile")
    public ProfileDto updateProfile(@RequestBody SelfProfileUpdate req) {
        return ProfileDto.of(accounts.updateSelf(req));
    }

    // ── 我的文章 ────────────────────────────────────────────

    @GetMapping("/posts")
    public Map<String, Object> listPosts(@RequestParam(required = false) String q,
                                         @RequestParam(required = false) String state,
                                         @RequestParam(defaultValue = "1") int page,
                                         @RequestParam(name = "per_page", defaultValue = "20") int perPage) {
        User me = accounts.requireUser();
        PageResult<AdminPostDto> result = posts.listOwnedBy(me.getLogin(), q, state, page, perPage);

        Map<String, Object> body = new HashMap<String, Object>();
        body.put("items", result.getItems());
        body.put("total", result.getTotal());
        return body;
    }

    @GetMapping("/posts/{number}")
    public AdminPostDto getPost(@PathVariable int number) {
        return posts.getOwned(number, accounts.requireUser().getLogin());
    }

    /**
     * 新建文章。作者是当前登录者 —— AdminService#currentAuthor 会去取，
     * 所以这里不必也不能由请求体指定作者。
     *
     * 走 createOwned 而不是 create：置顶和「建一个新标签」这两件事的影响
     * 越出了自己的空间，只有站长说了算（理由见 AdminService#apply）。
     */
    @PostMapping("/posts")
    @ResponseStatus(HttpStatus.CREATED)
    public AdminPostDto createPost(@RequestBody AdminPostRequest req) {
        accounts.requireUser();
        return posts.createOwned(req);
    }

    @PutMapping("/posts/{number}")
    public AdminPostDto updatePost(@PathVariable int number, @RequestBody AdminPostRequest req) {
        return posts.updateOwned(number, req, accounts.requireUser().getLogin());
    }

    @DeleteMapping("/posts/{number}")
    public Map<String, Object> deletePost(@PathVariable int number) {
        posts.deleteOwned(number, accounts.requireUser().getLogin());
        return ok();
    }

    /** 我用过的标签：编辑器只给注册用户推荐这些（新标签仍可现填现建） */
    @GetMapping("/labels")
    public List<String> labels() {
        return posts.labelNamesUsedBy(accounts.requireUser().getLogin());
    }

    // ── 我的标签（管理） ─────────────────────────────────────
    //
    // 标签是全站共用词表，谁都能用；这里管的是【自己创建】的那些的名字/颜色/描述。
    // 站长在 /api/admin/labels 里管所有人的，语义与这套对齐（越权在 Service 挡）。

    /** 我创建的标签（带颜色/描述/使用数） */
    @GetMapping("/labels/detail")
    public List<AdminLabelDto> myLabels() {
        return labels.listOwnedBy(accounts.requireUser());
    }

    @PostMapping("/labels")
    @ResponseStatus(HttpStatus.CREATED)
    public AdminLabelDto createLabel(@RequestBody LabelRequest req) {
        return labels.create(req, accounts.requireUser());
    }

    @PutMapping("/labels/{id}")
    public AdminLabelDto updateLabel(@PathVariable Long id, @RequestBody LabelRequest req) {
        return labels.update(id, req, accounts.requireUser());
    }

    @DeleteMapping("/labels/{id}")
    public Map<String, Object> deleteLabel(@PathVariable Long id,
                                           @RequestParam(defaultValue = "false") boolean force) {
        labels.delete(id, force, accounts.requireUser());
        return ok();
    }

    // ── 我的相册 ────────────────────────────────────────────

    @GetMapping("/photos")
    public Map<String, Object> listPhotos(@RequestParam(required = false) String album) {
        User me = accounts.requireUser();

        Map<String, Object> body = new HashMap<String, Object>();
        body.put("items", photos.listInSpace(me, album));
        body.put("albums", photos.albumsInSpace(me));
        return body;
    }

    @PostMapping("/photos")
    @ResponseStatus(HttpStatus.CREATED)
    public PhotoDto createPhoto(@RequestBody PhotoRequest req) {
        return photos.create(req, accounts.requireUser());
    }

    @PutMapping("/photos/{id}")
    public PhotoDto updatePhoto(@PathVariable Long id, @RequestBody PhotoRequest req) {
        return photos.update(id, req, accounts.requireUser());
    }

    @DeleteMapping("/photos/{id}")
    public Map<String, Object> deletePhoto(@PathVariable Long id) {
        photos.delete(id, accounts.requireUser());
        return ok();
    }

    // ── 我的音乐 ────────────────────────────────────────────
    //
    // 注册用户上传的歌一律 pending，等站长在后台审核队列通过后，才出现在
    // 自己空间的前台播放器里。各人的歌互相隔离，也进不了站长的歌单。

    @GetMapping("/music")
    public Map<String, Object> listMusic() {
        User me = accounts.requireUser();
        Map<String, Object> body = new HashMap<String, Object>();
        body.put("items", music.listOwned(me));
        body.put("autoplay", music.autoplayInSpace(me));
        return body;
    }

    /** 上传一首歌到自己的歌单，落 pending 等站长审核 */
    @PostMapping("/music/upload")
    @ResponseStatus(HttpStatus.CREATED)
    public MusicDto uploadMusic(@RequestParam("file") MultipartFile file,
                                @RequestParam(required = false) String title,
                                @RequestParam(required = false) String artist,
                                @RequestParam(required = false) String cover) {
        MusicRequest req = new MusicRequest();
        req.setUrl(uploads.storeAudio(file));
        req.setTitle(title == null ? "" : title);
        req.setArtist(artist == null ? "" : artist);
        req.setCover(cover == null ? "" : cover);
        return music.create(req, accounts.requireUser(), false);
    }

    /** 用外链加一首歌，同样落 pending */
    @PostMapping("/music")
    @ResponseStatus(HttpStatus.CREATED)
    public MusicDto createMusic(@RequestBody MusicRequest req) {
        return music.create(req, accounts.requireUser(), false);
    }

    @PutMapping("/music/{id}")
    public MusicDto updateMusic(@PathVariable Long id, @RequestBody MusicRequest req) {
        return music.update(id, req, accounts.requireUser());
    }

    @DeleteMapping("/music/{id}")
    public Map<String, Object> deleteMusic(@PathVariable Long id) {
        music.delete(id, accounts.requireUser());
        return ok();
    }

    @PostMapping("/music/reorder")
    public Map<String, Object> reorderMusic(@RequestBody List<Long> ids) {
        music.reorder(ids, accounts.requireUser());
        return ok();
    }

    @PutMapping("/music/autoplay")
    public Map<String, Object> musicAutoplay(@RequestBody Map<String, Object> body) {
        boolean on = Boolean.TRUE.equals(body.get("autoplay"));
        music.setAutoplay(accounts.requireUser(), on);
        return Collections.<String, Object>singletonMap("autoplay", on);
    }

    // ── 上传 ────────────────────────────────────────────────
    //
    // 和 /api/admin 那两个上传口是同一件事，只是落到自己名下。
    // 没有它们，注册用户在后台写文章时插不了图、往相册里也传不了照片 ——
    // 一个不能配图的编辑器等于不能用。

    /**
     * 编辑器里插图。addToAlbum 默认 false —— 默认【不】进相册，避免配图/头像/背景
     * 把相册搅乱。要同步进相册的，前端显式传 addToAlbum=true（编辑器开关）。
     */
    @PostMapping("/upload")
    public Map<String, Object> upload(@RequestParam("file") MultipartFile file,
                                      @RequestParam(defaultValue = "false") boolean addToAlbum) {
        String url = uploads.store(file);

        if (addToAlbum) {
            PhotoRequest req = new PhotoRequest();
            req.setUrl(url);
            // 原始文件名去扩展名当标题，同 /photos/upload：存盘名是 UUID，
            // 不给标题的话图片管理里就是一片「未命名」
            req.setTitle(com.zblog.admin.PhotoService.titleOrFileName(null, file.getOriginalFilename()));
            photos.create(req, accounts.requireUser());
        }

        Map<String, Object> body = new HashMap<String, Object>();
        body.put("url", url);
        // 方便前端直接插进 Markdown
        body.put("markdown", "![](" + url + ")");
        return body;
    }

    /** 传进【自己的】相册 */
    @PostMapping("/photos/upload")
    @ResponseStatus(HttpStatus.CREATED)
    public PhotoDto uploadPhoto(@RequestParam("file") MultipartFile file,
                                @RequestParam(required = false) String title,
                                @RequestParam(required = false) String album,
                                @RequestParam(required = false) String description,
                                @RequestParam(required = false) String takenAt) {

        PhotoRequest req = new PhotoRequest();
        req.setUrl(uploads.store(file));
        req.setTitle(com.zblog.admin.PhotoService.titleOrFileName(title, file.getOriginalFilename()));
        req.setAlbum(album == null ? "" : album);
        req.setDescription(description == null ? "" : description);
        req.setTakenAt(takenAt);

        return photos.create(req, accounts.requireUser());
    }

    private static Map<String, Object> ok() {
        return Collections.<String, Object>singletonMap("ok", Boolean.TRUE);
    }
}
