package com.zblog.account;

import com.zblog.domain.Message;
import lombok.Getter;

/** 聊天记录里的一条。mine=true 表示是我发的（前端靠它决定气泡靠左还是靠右） */
@Getter
public class MessageDto {
    private final Long id;
    private final String from;
    private final String to;
    private final String body;
    private final boolean mine;
    private final boolean unread;
    private final String createdAt;

    public MessageDto(Message m, Long meId) {
        this.id = m.getId();
        this.from = m.getSender().getLogin();
        this.to = m.getRecipient().getLogin();
        this.body = m.getBody();
        this.mine = m.getSender().getId().equals(meId);
        // 对方发来、且还没被标记已读的消息 —— 前端靠它定位「最早未读」
        this.unread = !this.mine && m.getReadAt() == null;
        this.createdAt = m.getCreatedAt().toString();
    }
}
