package com.zblog.admin;

import lombok.Getter;
import lombok.Setter;

/** 新增 / 编辑相册照片的请求体 */
@Getter
@Setter
public class PhotoRequest {

    /** /uploads/... 或完整 URL；新增时必填 */
    private String url;

    private String title = "";

    /** 相册名，留空归入未分组 */
    private String album = "";

    private String description = "";

    private Integer sortOrder;

    /** ISO-8601，如 2025-06-01T00:00:00Z；留空表示未填 */
    private String takenAt;
}
