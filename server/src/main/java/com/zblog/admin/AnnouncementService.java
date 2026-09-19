package com.zblog.admin;

import com.zblog.domain.Announcement;
import com.zblog.domain.User;
import com.zblog.repo.AnnouncementRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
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

    /**
     * 前台要的那一条：还挂着、且没过期的里面最新的一条。
     * 没有（全下架、全过期、一条都没发过）时返回 null，前台就不显示。
     */
    public AnnouncementDto latest() {
        List<Announcement> live = announcements.findLive(Instant.now(), PageRequest.of(0, 1));
        return live.isEmpty() ? null : AnnouncementDto.of(live.get(0));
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
        applyExpiry(a, req.getExpiresInDays());
        a.setUpdatedAt(Instant.now());
    }

    /**
     * 显示时长 → 到期时刻。三种取值分得很清：
     *   不传（null）—— 不动现有的期限。编辑时只改标题正文，别把期限顺手清了；
     *                   新建时字段本来就是空的，等于不限期。
     *   0 或负数   —— 明确设成不限期（站长把下拉拨回「不限期」）。
     *   N          —— 从【现在】起 N 天。续期就是重新选一次天数。
     */
    private static void applyExpiry(Announcement a, Integer days) {
        if (days == null) return;
        a.setExpiresAt(days <= 0 ? null : Instant.now().plus(days, ChronoUnit.DAYS));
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
