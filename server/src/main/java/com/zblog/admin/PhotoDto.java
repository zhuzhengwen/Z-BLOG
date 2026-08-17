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
    private final String title;
    private final String album;
    private final String description;
    private final int sortOrder;
    /** 拍摄时间，没填就是空串 */
    private final String takenAt;
    private final String createdAt;

    public static PhotoDto of(Photo p) {
        return new PhotoDto(
                p.getId(),
                p.getUrl(),
                p.getTitle() == null ? "" : p.getTitle(),
                p.getAlbum() == null ? "" : p.getAlbum(),
                p.getDescription() == null ? "" : p.getDescription(),
                p.getSortOrder() == null ? 0 : p.getSortOrder(),
                p.getTakenAt() == null ? "" : p.getTakenAt().toString(),
                p.getCreatedAt().toString());
    }
}
