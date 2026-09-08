package com.zblog.admin;

import com.zblog.domain.Photo;
import lombok.AllArgsConstructor;
import lombok.Getter;

/** 相册照片的对外形状 */
@Getter
@AllArgsConstructor
public class PhotoDto {
    private final Long id;
    private final String url;
    /** 缩略图地址；没有缩略图时和 url 相同 */
    private final String thumbUrl;
    /** 中等预览图地址（手机全屏看图用）；没有时和 url 相同 */
    private final String previewUrl;
    private final String title;
    private final String album;
    private final String description;
    private final int sortOrder;
    /** 拍摄时间，没填就是空串 */
    private final String takenAt;
    private final String createdAt;
    /** 上传人昵称（没设昵称回落到 login；owner 为空标「已注销」） */
    private final String ownerName;
    /** 上传人登录名，前端要跳作者主页/筛选时用 */
    private final String ownerLogin;

    public static PhotoDto of(Photo p) {
        return of(p, p.getUrl(), p.getUrl());
    }

    /** 带缩略图 + 预览图的工厂方法；两者由调用方（Service）查磁盘确定 */
    public static PhotoDto of(Photo p, String thumbUrl, String previewUrl) {
        com.zblog.domain.User owner = p.getOwner();
        String ownerLogin = owner == null ? "" : owner.getLogin();
        String ownerName  = owner == null
                ? "已注销"
                : (owner.getName() != null && !owner.getName().isEmpty() ? owner.getName() : owner.getLogin());

        return new PhotoDto(
                p.getId(),
                p.getUrl(),
                thumbUrl == null ? p.getUrl() : thumbUrl,
                previewUrl == null ? p.getUrl() : previewUrl,
                p.getTitle() == null ? "" : p.getTitle(),
                p.getAlbum() == null ? "" : p.getAlbum(),
                p.getDescription() == null ? "" : p.getDescription(),
                p.getSortOrder() == null ? 0 : p.getSortOrder(),
                p.getTakenAt() == null ? "" : p.getTakenAt().toString(),
                p.getCreatedAt().toString(),
                ownerName,
                ownerLogin);
    }
}
