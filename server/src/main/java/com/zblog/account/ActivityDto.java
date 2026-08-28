package com.zblog.account;

import lombok.AllArgsConstructor;
import lombok.Getter;

/**
 * 「我的文章」上的一条互动（点赞 / 评论），给手机 App 拉去做通知栏提醒。
 *
 * 有意做得很扁：客户端只需要「谁、对哪篇、干了什么、什么时候」四要素就能
 * 拼出一条通知，不必再回查文章或用户。
 */
@Getter
@AllArgsConstructor
public class ActivityDto {

    /** like / comment */
    private final String type;

    private final int postNumber;
    private final String postTitle;

    private final String actorName;
    private final String actorLogin;
    private final String actorAvatar;

    /** 评论正文（点赞为空串） */
    private final String excerpt;

    private final String createdAt;
}
