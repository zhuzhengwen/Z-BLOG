package com.zblog.admin;

import com.zblog.domain.Announcement;
import com.zblog.domain.User;
import com.zblog.repo.AnnouncementRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.stream.Collectors;

/**
 * 站点公告的增删改查。
 *
 * 写入口只有站长（/api/admin/announcements，整段由 SecurityConfig 收在
 * hasRole('ADMIN') 后面）；读是公开的，前台拿「还挂着的最新一条」。
 */
@Service
@Transactional(readOnly = true)
public class AnnouncementService {

    /** 标题、正文的长度上限，和建表时的列宽对齐 */
    private static final int TITLE_MAX = 255;
    private static final int BODY_MAX = 2000;

    private final AnnouncementRepository announcements;

    public AnnouncementService(AnnouncementRepository announcements) {
        this.announcements = announcements;
    }

    /** 后台列表：挂着的和下架的都给，新的在前 */
    public List<AnnouncementDto> list() {
        return announcements.findAllByOrderByCreatedAtDescIdDesc().stream()
                .map(AnnouncementDto::of)
                .collect(Collectors.toList());
    }

    /** 前台要的那一条；一条都没有（或全下架了）时返回 null，前台就不显示 */
    public AnnouncementDto latest() {
        return announcements.findFirstByActiveTrueOrderByCreatedAtDescIdDesc()
                .map(AnnouncementDto::of)
                .orElse(null);
    }

    @Transactional
    public AnnouncementDto create(AnnouncementRequest req, User author) {
        Announcement a = new Announcement();
        a.setCreatedAt(Instant.now());
        a.setAuthor(author);
        apply(a, req);
        return AnnouncementDto.of(announcements.save(a));
    }

    @Transactional
    public AnnouncementDto update(Long id, AnnouncementRequest req) {
        Announcement a = mustFind(id);
        apply(a, req);
        return AnnouncementDto.of(announcements.save(a));
    }

    @Transactional
    public void delete(Long id) {
        announcements.delete(mustFind(id));
    }

    // ── 内部 ────────────────────────────────────────────────

    private void apply(Announcement a, AnnouncementRequest req) {
        if (req == null || !StringUtils.hasText(req.getTitle())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "公告标题不能为空");
        }
        a.setTitle(trimTo(req.getTitle(), TITLE_MAX));
        a.setBody(trimTo(req.getBody(), BODY_MAX));
        // 不传当作挂着：App 那边只发标题和正文，发出来就是要给人看的
        a.setActive(!Boolean.FALSE.equals(req.getActive()));
        a.setUpdatedAt(Instant.now());
    }

    private Announcement mustFind(Long id) {
        return announcements.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "公告不存在"));
    }

    private static String trimTo(String raw, int max) {
        String v = raw == null ? "" : raw.trim();
        return v.length() > max ? v.substring(0, max) : v;
    }
}
