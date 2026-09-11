package com.zblog.admin;

import com.zblog.account.AccountService;
import com.zblog.domain.User;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 站长的音乐播放器管理。
 *
 * 整个 /api/admin/** 由 SecurityConfig 收在 hasRole('ADMIN') 后面，所以这里
 * 的「当前用户」必是站长。站长在这里看/管【全站所有人】的歌（列表里能看到每个
 * 注册用户的投稿并直接管理），另有一个审核队列处理待审投稿。注册用户管自己的
 * 歌走 /api/me/music。自动播放开关、歌单排序仍是站长自己空间的事。
 */
@RestController
@RequestMapping("/api/admin/music")
public class MusicController {

    private final MusicService music;
    private final UploadService uploads;
    private final AccountService accounts;

    public MusicController(MusicService music, UploadService uploads, AccountService accounts) {
        this.music = music;
        this.uploads = uploads;
        this.accounts = accounts;
    }

    /** 全站所有人的歌（含各种状态）+ 站长自己空间的自动播放开关 + 待审数 */
    @GetMapping
    public Map<String, Object> list() {
        User me = accounts.requireUser();
        Map<String, Object> body = new HashMap<>();
        body.put("items", music.listAll());
        body.put("autoplay", music.autoplayInSpace(me));
        body.put("pendingCount", music.pendingCount());
        return body;
    }

    /** 上传一首歌到站长自己的歌单，直接通过审核 */
    @PostMapping("/upload")
    @ResponseStatus(HttpStatus.CREATED)
    public MusicDto upload(@RequestParam("file") MultipartFile file,
                           @RequestParam(required = false) String title,
                           @RequestParam(required = false) String artist,
                           @RequestParam(required = false) String cover) {
        MusicRequest req = new MusicRequest();
        req.setUrl(uploads.storeAudio(file));
        req.setTitle(title == null ? "" : title);
        req.setArtist(artist == null ? "" : artist);
        req.setCover(cover == null ? "" : cover);
        return music.create(req, accounts.requireUser(), true);
    }

    /** 用外链地址加一首歌 */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public MusicDto create(@RequestBody MusicRequest req) {
        return music.create(req, accounts.requireUser(), true);
    }

    @PutMapping("/{id}")
    public MusicDto update(@PathVariable Long id, @RequestBody MusicRequest req) {
        return music.update(id, req, accounts.requireUser());
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@PathVariable Long id) {
        music.delete(id, accounts.requireUser());
        return ok();
    }

    /** 重排站长自己的歌单 */
    @PostMapping("/reorder")
    public Map<String, Object> reorder(@RequestBody List<Long> ids) {
        music.reorder(ids, accounts.requireUser());
        return ok();
    }

    /** 打开页面是否立刻自动播放（站长空间） */
    @PutMapping("/autoplay")
    public Map<String, Object> autoplay(@RequestBody Map<String, Object> body) {
        boolean on = Boolean.TRUE.equals(body.get("autoplay"));
        music.setAutoplay(accounts.requireUser(), on);
        return Collections.singletonMap("autoplay", on);
    }

    // ── 审核队列 ────────────────────────────────────────────

    /** 全站待审核的投稿 */
    @GetMapping("/pending")
    public List<MusicDto> pending() {
        return music.pending();
    }

    @PostMapping("/{id}/approve")
    public MusicDto approve(@PathVariable Long id) {
        return music.approve(id);
    }

    @PostMapping("/{id}/reject")
    public MusicDto reject(@PathVariable Long id) {
        return music.reject(id);
    }

    private static Map<String, Object> ok() {
        return Collections.singletonMap("ok", Boolean.TRUE);
    }
}
