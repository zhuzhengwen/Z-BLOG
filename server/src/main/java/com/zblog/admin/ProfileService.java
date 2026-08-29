package com.zblog.admin;

import com.zblog.domain.User;
import com.zblog.repo.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;

/**
 * 站长个人信息。
 *
 * 改的就是 users 里 is_owner=true 那一行 —— 公开接口 /users/{login} 和
 * 文章作者展示读的都是它，这里存完前台立刻变。
 */
@Service
@Transactional(readOnly = true)
public class ProfileService {

    /** 与 --set-password 保持一致的下限 */
    private static final int MIN_PASSWORD_LENGTH = 6;

    private final UserRepository users;
    private final PasswordEncoder encoder;

    public ProfileService(UserRepository users, PasswordEncoder encoder) {
        this.users = users;
        this.encoder = encoder;
    }

    public ProfileDto get() {
        return ProfileDto.of(owner());
    }

    @Transactional
    public ProfileDto update(ProfileRequest req) {
        if (req == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "没有收到内容");
        }

        User user = owner();

        if (req.getName() != null)      user.setName(trimTo(req.getName(), 128));
        if (req.getAvatarUrl() != null) user.setAvatarUrl(normalizeAvatar(req.getAvatarUrl()));
        if (req.getBio() != null)       user.setBio(trimTo(req.getBio(), 512));
        if (req.getLocation() != null)  user.setLocation(trimTo(req.getLocation(), 128));
        if (req.getBlog() != null)      user.setBlog(trimTo(req.getBlog(), 255));
        if (req.getHtmlUrl() != null)   user.setHtmlUrl(trimTo(req.getHtmlUrl(), 512));
        if (req.getFollowers() != null)   user.setFollowers(Math.max(0, req.getFollowers()));
        if (req.getPublicRepos() != null) user.setPublicRepos(Math.max(0, req.getPublicRepos()));
        if (req.getSchool() != null)    user.setSchool(trimTo(req.getSchool(), 128));
        if (req.getCompany() != null)   user.setCompany(trimTo(req.getCompany(), 128));
        if (req.getJobTitle() != null)  user.setJobTitle(trimTo(req.getJobTitle(), 128));
        if (req.getHobbies() != null)   user.setHobbies(trimTo(req.getHobbies(), 255));
        if (req.getPhotos() != null)    user.setPhotos(joinPhotos(req.getPhotos()));

        if (StringUtils.hasText(req.getNewPassword())) {
            changePassword(user, req.getCurrentPassword(), req.getNewPassword());
        }

        user.setUpdatedAt(Instant.now());
        return ProfileDto.of(users.save(user));
    }

    // ── 内部 ────────────────────────────────────────────────

    private void changePassword(User user, String current, String next) {
        if (!StringUtils.hasText(user.getPasswordHash())) {
            // 理论上进不到这里：没设过密码就登不进后台
            throw new ResponseStatusException(HttpStatus.CONFLICT, "账号还没有密码，请先用 --set-password 设置");
        }
        if (!StringUtils.hasText(current) || !encoder.matches(current, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "当前密码不对");
        }
        if (next.length() < MIN_PASSWORD_LENGTH) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "新密码太短，至少 " + MIN_PASSWORD_LENGTH + " 位");
        }
        user.setPasswordHash(encoder.encode(next));
    }

    /**
     * 前端 render.js 会在头像 URL 后面硬拼 "&s=40"，所以存的时候必须自带查询串，
     * 否则拼出来是个 "...png&s=40" 的坏地址。没有 ? 就补一个。
     */
    private static String normalizeAvatar(String raw) {
        String v = trimTo(raw, 512);
        if (!StringUtils.hasText(v)) return "";
        return v.contains("?") ? v : v + "?v=1";
    }

    private User owner() {
        return users.findFirstByOwnerTrue()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                        "找不到站长账号，请先跑 --migrate 或 --set-password"));
    }

    private static String trimTo(String raw, int max) {
        String v = raw == null ? "" : raw.trim();
        return v.length() > max ? v.substring(0, max) : v;
    }

    /** 照片列表 → 换行分隔文本：去空、逐条限长、最多 12 张（和注册用户口径一致） */
    private static String joinPhotos(java.util.List<String> urls) {
        StringBuilder sb = new StringBuilder();
        int n = 0;
        for (String raw : urls) {
            if (n >= 12) break;
            String u = raw == null ? "" : raw.trim();
            if (u.isEmpty()) continue;
            if (u.length() > 512) u = u.substring(0, 512);
            if (sb.length() > 0) sb.append('\n');
            sb.append(u);
            n++;
        }
        return sb.toString();
    }
}
