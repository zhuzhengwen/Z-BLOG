package com.zblog.admin;

import com.zblog.domain.MusicTrack;
import lombok.AllArgsConstructor;
import lombok.Getter;

/** 一首歌的对外形状。前台播放器和后台管理共用，后台多看到 status/owner */
@Getter
@AllArgsConstructor
public class MusicDto {
    private final Long id;
    private final String title;
    private final String artist;
    private final String url;
    private final String cover;
    private final int sortOrder;
    private final String status;
    /** 投稿人 login，空串表示站点公共内容（站长）。审核队列靠它显示是谁传的 */
    private final String owner;
    private final String createdAt;

    public static MusicDto of(MusicTrack t) {
        return new MusicDto(
                t.getId(),
                t.getTitle() == null ? "" : t.getTitle(),
                t.getArtist() == null ? "" : t.getArtist(),
                t.getUrl(),
                t.getCover() == null ? "" : t.getCover(),
                t.getSortOrder() == null ? 0 : t.getSortOrder(),
                t.getStatus(),
                t.getOwner() == null ? "" : t.getOwner().getLogin(),
                t.getCreatedAt().toString());
    }
}
