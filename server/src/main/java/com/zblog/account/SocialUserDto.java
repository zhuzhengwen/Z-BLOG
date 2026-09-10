package com.zblog.account;

import com.zblog.domain.User;
import lombok.Getter;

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
    private final String relation;
    private final long postCount;
    /** 只有 pending_in（对方申请我）时有意义：那条 friendship 的 id，用于接受/拒绝 */
    private final Long requestId;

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
        this.relation = relation;
        this.postCount = postCount;
        this.requestId = requestId;
    }
}
