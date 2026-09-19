package com.zblog.admin;

import com.zblog.account.AccountService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * 站长的公告管理。
 *
 * 单开一个 Controller 而不是并进 AdminSiteController：公告和那边的页面、菜单、
 * 应用图标没有共用的东西，塞进去只会让那个已经十来个依赖的构造器更长。
 * 整段 /api/admin/** 由 SecurityConfig 收在 hasRole('ADMIN') 后面，所以这里
 * 不必再自己判角色。
 */
@RestController
@RequestMapping("/api/admin/announcements")
public class AnnouncementController {

    private final AnnouncementService announcements;
    private final AccountService accounts;

    public AnnouncementController(AnnouncementService announcements, AccountService accounts) {
        this.announcements = announcements;
        this.accounts = accounts;
    }

    @GetMapping
    public List<AnnouncementDto> list() {
        return announcements.list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public AnnouncementDto create(@RequestBody AnnouncementRequest req) {
        return announcements.create(req, accounts.requireUser());
    }

    @PutMapping("/{id}")
    public AnnouncementDto update(@PathVariable Long id, @RequestBody AnnouncementRequest req) {
        return announcements.update(id, req);
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@PathVariable Long id) {
        announcements.delete(id);
        return Collections.singletonMap("ok", true);
    }
}
