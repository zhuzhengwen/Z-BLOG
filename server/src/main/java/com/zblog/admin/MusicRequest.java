package com.zblog.admin;

import lombok.Getter;
import lombok.Setter;

/** 新增 / 编辑一首歌的请求体 */
@Getter
@Setter
public class MusicRequest {

    /** /uploads/... 或完整 URL；新增时必填 */
    private String url;

    private String title = "";

    private String artist = "";

    /** 封面图 URL，留空用默认图案 */
    private String cover = "";

    private Integer sortOrder;
}
