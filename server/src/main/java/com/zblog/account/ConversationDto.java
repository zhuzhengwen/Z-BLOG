package com.zblog.account;

import com.zblog.domain.User;
import lombok.Getter;

/** 消息 tab 的一行：对端是谁 + 最后一条 + 未读数 */
@Getter
public class ConversationDto {
    private final String login;
    private final String name;
    private final String avatarUrl;
    private final String lastBody;
    private final String lastAt;
    private final boolean lastMine;
    private final long unread;

    public ConversationDto(User peer, String lastBody, String lastAt, boolean lastMine, long unread) {
        this.login = peer.getLogin();
        this.name = peer.getName() == null || peer.getName().isEmpty() ? peer.getLogin() : peer.getName();
        this.avatarUrl = peer.getAvatarUrl() == null ? "" : peer.getAvatarUrl();
        this.lastBody = lastBody;
        this.lastAt = lastAt;
        this.lastMine = lastMine;
        this.unread = unread;
    }
}
