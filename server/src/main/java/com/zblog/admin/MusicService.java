package com.zblog.admin;

import com.zblog.domain.MusicTrack;
import com.zblog.domain.User;
import com.zblog.repo.MusicTrackRepository;
import com.zblog.repo.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.stream.Collectors;

/**
 * 音乐歌单的增删改查与审核。
 *
 * 归属与越权的规矩和 {@link PhotoService} 一样：每个「操作自己的」入口都把当前
 * 登录者传进来，不属于你的一律当 404（403 会白送一个存在性探针）。站长（owner）
 * 额外能碰无主内容，注册用户只能碰自己名下的。
 *
 * 审核：注册用户上传落 pending，前台播放器不放；站长在审核队列里 approve 之后
 * 才在该用户空间的播放器里出现。站长自己上传的直接 approved，无需自审。
 */
@Service
@Transactional(readOnly = true)
public class MusicService {

    private final MusicTrackRepository tracks;
    private final UserRepository users;

    public MusicService(MusicTrackRepository tracks, UserRepository users) {
        this.tracks = tracks;
        this.users = users;
    }

    // ── 前台播放器 ──────────────────────────────────────────

    /** 某个空间里已通过审核的歌单，前台播放器读它 */
    public List<MusicDto> playlistInSpace(User space) {
        if (space == null) return java.util.Collections.emptyList();
        boolean includeUnowned = Boolean.TRUE.equals(space.getOwner());
        return tracks.findApprovedInSpace(space.getId(), includeUnowned).stream()
                .map(MusicDto::of).collect(Collectors.toList());
    }

    /** 这个空间「打开即自动播放」的开关 */
    public boolean autoplayInSpace(User space) {
        return space != null && !Boolean.FALSE.equals(space.getMusicAutoplay());
    }

    // ── 后台管理（本人 / 站长视角）──────────────────────────

    /**
     * 某人在自己空间里的全部歌（含待审核 / 被驳回），供后台管理列表用。
     *
     * 站长看到的是【自己空间】的歌 —— 无主内容 + 挂在站长名下的，
     * 【不含】其他注册用户投稿的歌。别人的投稿只在审核队列里出现。
     */
    public List<MusicDto> listOwned(User owner) {
        if (owner == null) return java.util.Collections.emptyList();
        boolean includeUnowned = Boolean.TRUE.equals(owner.getOwner());
        return tracks.findAllInSpace(owner.getId(), includeUnowned).stream()
                .map(MusicDto::of).collect(Collectors.toList());
    }

    /**
     * 全站所有人的歌（含各状态），供站长在后台音乐管理里统一查看/管理。
     * 与 listOwned 的区别：listOwned 只看自己空间，这个跨所有空间。
     */
    public List<MusicDto> listAll() {
        return tracks.findAllOrdered().stream()
                .map(MusicDto::of).collect(Collectors.toList());
    }

    /**
     * 新增一首歌。approved=true 直接通过（站长自己传的），false 落 pending
     * （注册用户投稿）。sortOrder 不传就接到该空间末尾。
     */
    @Transactional
    public MusicDto create(MusicRequest req, User owner, boolean approved) {
        if (req == null || !StringUtils.hasText(req.getUrl())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "音频地址不能为空");
        }

        MusicTrack t = new MusicTrack();
        t.setOwner(owner);
        t.setUrl(req.getUrl().trim());
        t.setStatus(approved ? MusicTrack.APPROVED : MusicTrack.PENDING);
        t.setCreatedAt(Instant.now());
        apply(t, req);
        if (req.getSortOrder() == null) {
            t.setSortOrder(nextSortOrder(owner));
        }
        return MusicDto.of(tracks.save(t));
    }

    @Transactional
    public MusicDto update(Long id, MusicRequest req, User requiredOwner) {
        MusicTrack t = requiredOwner == null ? mustFind(id) : mustOwn(id, requiredOwner);
        if (StringUtils.hasText(req.getUrl())) {
            t.setUrl(req.getUrl().trim());
        }
        apply(t, req);
        return MusicDto.of(tracks.save(t));
    }

    @Transactional
    public void delete(Long id, User requiredOwner) {
        tracks.delete(requiredOwner == null ? mustFind(id) : mustOwn(id, requiredOwner));
    }

    /**
     * 重排一个空间里的歌单。ids 是新顺序，逐条写 sortOrder。
     * 只动传进来的、且属于这个空间的那些，别人的歌一概不碰。
     */
    @Transactional
    public void reorder(List<Long> ids, User requiredOwner) {
        if (ids == null || ids.isEmpty()) return;
        int order = 0;
        for (Long id : ids) {
            MusicTrack t = requiredOwner == null ? mustFind(id) : mustOwn(id, requiredOwner);
            t.setSortOrder(order++);
            tracks.save(t);
        }
    }

    /** 设置某个空间的「打开即自动播放」开关，写在空间主人那行上 */
    @Transactional
    public void setAutoplay(User space, boolean on) {
        if (space == null) return;
        space.setMusicAutoplay(on);
        users.save(space);
    }

    // ── 审核队列（仅站长）──────────────────────────────────

    /** 全站待审核的投稿 */
    public List<MusicDto> pending() {
        return tracks.findByStatusOrderByCreatedAt(MusicTrack.PENDING).stream()
                .map(MusicDto::of).collect(Collectors.toList());
    }

    public long pendingCount() {
        return tracks.countByStatus(MusicTrack.PENDING);
    }

    /** 审核通过：通过后接到投稿人自己空间歌单的末尾 */
    @Transactional
    public MusicDto approve(Long id) {
        MusicTrack t = mustFind(id);
        t.setStatus(MusicTrack.APPROVED);
        t.setSortOrder(nextSortOrder(t.getOwner()));
        return MusicDto.of(tracks.save(t));
    }

    @Transactional
    public MusicDto reject(Long id) {
        MusicTrack t = mustFind(id);
        t.setStatus(MusicTrack.REJECTED);
        return MusicDto.of(tracks.save(t));
    }

    // ── 内部 ────────────────────────────────────────────────

    private MusicTrack mustOwn(Long id, User owner) {
        MusicTrack t = mustFind(id);
        boolean mine = t.getOwner() != null && t.getOwner().getId().equals(owner.getId());
        // 站长能管所有人的歌（含无主内容）；注册用户只能管自己的
        boolean imSiteOwner = Boolean.TRUE.equals(owner.getOwner());
        if (!mine && !imSiteOwner) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "歌曲不存在");
        }
        return t;
    }

    private MusicTrack mustFind(Long id) {
        return tracks.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "歌曲不存在"));
    }

    /** 该空间当前最大 sortOrder + 1；空歌单从 0 起 */
    private int nextSortOrder(User owner) {
        if (owner == null) return 0;
        boolean includeUnowned = Boolean.TRUE.equals(owner.getOwner());
        return tracks.findAllInSpace(owner.getId(), includeUnowned).stream()
                .mapToInt(t -> t.getSortOrder() == null ? 0 : t.getSortOrder())
                .max().orElse(-1) + 1;
    }

    private void apply(MusicTrack t, MusicRequest req) {
        t.setTitle(trimTo(req.getTitle(), 255));
        t.setArtist(trimTo(req.getArtist(), 255));
        t.setCover(trimTo(req.getCover(), 512));
        if (req.getSortOrder() != null) {
            t.setSortOrder(req.getSortOrder());
        }
    }

    private static String trimTo(String raw, int max) {
        String v = raw == null ? "" : raw.trim();
        return v.length() > max ? v.substring(0, max) : v;
    }
}
