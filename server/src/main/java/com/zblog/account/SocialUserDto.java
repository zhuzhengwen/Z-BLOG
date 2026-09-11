package com.zblog.account;

import com.zblog.domain.User;
import lombok.Getter;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * 通讯录/搜索/资料页里的一个人。
 *
 * relation 是「此人相对当前登录者」的关系，前端据此决定按钮：
 *   self        —— 就是我自己
 *   friend      —— 已是好友（可发消息 / 删好友）
 *   pending_out —— 我已申请，等对方通过
 *   pending_in  —— 对方申请了我，等我通过
 *   none        —— 陌生人（可加好友）
 */
@Getter
public class SocialUserDto {

    public static final String SELF = "self";
    public static final String FRIEND = "friend";
    public static final String PENDING_OUT = "pending_out";
    public static final String PENDING_IN = "pending_in";
    public static final String NONE = "none";

    private final String login;
    private final String name;
    private final String avatarUrl;
    /** 资料页/空间的背景墙 */
    private final String coverUrl;
    private final String blog;
    private final String bio;
    /** 资料标签行用：所在地 / 单位 / 职位 / 学校 */
    private final String location;
    private final String company;
    private final String jobTitle;
    private final String school;
    /** 爱好，逗号分隔，前端渲染成标签 */
    private final String hobbies;
    /** 精选照片 URL 列表（存库是换行分隔，这里拆成数组给资料卡铺缩略图） */
    private final List<String> photos;
    private final String relation;
    private final long postCount;
    /** 只有 pending_in（对方申请我）时有意义：那条 friendship 的 id，用于接受/拒绝 */
    private final Long requestId;

    /** 网络状态：最近活跃过就算在线。通讯录点一颗绿点，离线显示灰点 */
    private final boolean online;
    /** 最后活跃时间 ISO 串（可空，从没上报过就是 null）。离线时前端拿它算「几分钟前活跃」 */
    private final String lastSeenAt;

    /** 多久没活跃就算离线：留足几轮轮询 + 短暂后台的余量 */
    private static final Duration ONLINE_WINDOW = Duration.ofMinutes(3);

    public SocialUserDto(User u, String relation, long postCount, Long requestId) {
        this.login = u.getLogin();
        this.name = u.getName() == null || u.getName().isEmpty() ? u.getLogin() : u.getName();
        this.avatarUrl = u.getAvatarUrl() == null ? "" : u.getAvatarUrl();
        this.coverUrl = u.getCoverUrl() == null ? "" : u.getCoverUrl();
        this.blog = u.getBlog() == null ? "" : u.getBlog();
        this.bio = u.getBio() == null ? "" : u.getBio();
        this.location = u.getLocation() == null ? "" : u.getLocation();
        this.company = u.getCompany() == null ? "" : u.getCompany();
        this.jobTitle = u.getJobTitle() == null ? "" : u.getJobTitle();
        this.school = u.getSchool() == null ? "" : u.getSchool();
        this.hobbies = u.getHobbies() == null ? "" : u.getHobbies();
        this.photos = splitPhotos(u.getPhotos());
        this.relation = relation;
        this.postCount = postCount;
        this.requestId = requestId;

        Instant seen = u.getLastSeenAt();
        this.lastSeenAt = seen == null ? null : seen.toString();
        this.online = seen != null && Duration.between(seen, Instant.now()).compareTo(ONLINE_WINDOW) < 0;
    }

    /** 换行分隔的照片文本 → URL 列表，去掉空行 */
    private static List<String> splitPhotos(String raw) {
        List<String> out = new ArrayList<>();
        if (raw == null || raw.isEmpty()) return out;
        for (String line : raw.split("\n")) {
            String u = line.trim();
            if (!u.isEmpty()) out.add(u);
        }
        return out;
    }
}
