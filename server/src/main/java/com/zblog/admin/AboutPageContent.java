package com.zblog.admin;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** 两端的关于我编辑器共用的标题和 Markdown 正文。 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class AboutPageContent {
    private String title;
    private String body;
    private String updatedAt;
}
