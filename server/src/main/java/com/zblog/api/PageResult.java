package com.zblog.api;

import lombok.AllArgsConstructor;
import lombok.Getter;

import java.util.List;

/** 一页数据 + 总数。总数用于拼 Link 分页头。 */
@Getter
@AllArgsConstructor
public class PageResult<T> {
    private final List<T> items;
    private final long total;
}
