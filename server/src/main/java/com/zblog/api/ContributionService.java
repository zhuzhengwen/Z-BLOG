package com.zblog.api;

import com.zblog.repo.PhotoRepository;
import com.zblog.repo.PostRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;

/**
 * 门户上那张热力贡献图的数据。
 *
 * 「一次贡献」= 那天发布了一篇文章，或者往相册里传了一张照片。刻意把两者
 * 合起来算：站长在这个站上产出的东西就这两类，分成两张图只会让本来就
 * 稀疏的格子更稀疏，看不出任何节奏。
 *
 * 聚合放在【Java 里】而不是写 group by date：日期截断的函数名
 * PostgreSQL（date_trunc）和测试用的 H2 不一样，一句 JPQL 覆盖不了两边；
 * 而这张表的量级是个人博客的几百到几千行，全捞回来按天累加毫无压力。
 */
@Service
@Transactional(readOnly = true)
public class ContributionService {

    /** 早于这一年的数据不给年份选择器 —— 这个站不可能有 2000 年的文章 */
    private static final int MIN_YEAR = 2000;

    private final PostRepository posts;
    private final PhotoRepository photos;

    public ContributionService(PostRepository posts, PhotoRepository photos) {
        this.posts = posts;
        this.photos = photos;
    }

    /** 默认视图的跨度：和 GitHub 一样，是「截至今天的最近 53 周」而不是本年度 */
    private static final int DEFAULT_WEEKS = 53;

    /**
     * 一段日期区间里每天的贡献数。
     *
     * 区间而不是「某一年」：默认视图要的是滚动的最近 53 周（截止今天），
     * 按自然年切的话，一月份看这张图会是一整片空白，八月份看则右边三分之一
     * 全是还没到的日子 —— 两头都不好看，而中间那几个月才碰巧正常。
     * 年份按钮传 from/to 就是那一年的 1 月 1 日到 12 月 31 日。
     *
     * 返回的 days 只有【有贡献的那些天】，空白格子交给前端补 ——
     * 一年 365 个 {date,count:0} 传下去有 90% 是零，纯属浪费。
     */
    public Map<String, Object> range(LocalDate from, LocalDate to, Long spaceId, boolean includeUnowned) {
        ZoneId zone = ZoneId.systemDefault();
        LocalDate today = LocalDate.now(zone);

        // 缺一头就按默认窗口补：只给 from 就是从那天起 53 周，只给 to 就是
        // 到那天为止 53 周，都不给就是截至今天的 53 周
        LocalDate end = to != null ? to : (from != null ? from.plusWeeks(DEFAULT_WEEKS) : today);
        LocalDate start = from != null ? from : end.minusWeeks(DEFAULT_WEEKS).plusDays(1);

        if (end.isBefore(start)) {
            LocalDate swap = start;
            start = end;
            end = swap;
        }

        Map<LocalDate, int[]> byDay = new TreeMap<LocalDate, int[]>();
        TreeSet<Integer> years = new TreeSet<Integer>();

        List<Instant> postTimes = spaceId == null
                ? posts.findPublishedCreatedAt()
                : posts.findPublishedCreatedAtByAuthor(spaceId);
        List<Instant> photoTimes = spaceId == null
                ? photos.findAllCreatedAt()
                : photos.findCreatedAtInSpace(spaceId, includeUnowned);

        for (Instant at : postTimes) {
            tally(byDay, years, at, zone, 0);
        }
        for (Instant at : photoTimes) {
            tally(byDay, years, at, zone, 1);
        }
        years.add(today.getYear());

        List<Map<String, Object>> days = new ArrayList<Map<String, Object>>();
        int total = 0;
        for (Map.Entry<LocalDate, int[]> e : byDay.entrySet()) {
            LocalDate day = e.getKey();
            if (day.isBefore(start) || day.isAfter(end)) continue;

            int[] counts = e.getValue();
            int sum = counts[0] + counts[1];
            total += sum;

            Map<String, Object> row = new HashMap<String, Object>();
            row.put("date", day.toString());
            row.put("count", sum);
            row.put("posts", counts[0]);
            row.put("photos", counts[1]);
            days.add(row);
        }

        Map<String, Object> body = new HashMap<String, Object>();
        body.put("from", start.toString());
        body.put("to", end.toString());
        body.put("today", today.toString());
        body.put("total", total);
        body.put("days", days);
        // 倒序：年份选择器上「今年」在最上面，和 GitHub 一样
        body.put("years", new ArrayList<Integer>(years.descendingSet()));
        return body;
    }

    private static void tally(Map<LocalDate, int[]> byDay, TreeSet<Integer> years,
                              Instant at, ZoneId zone, int slot) {
        if (at == null) return;
        LocalDate day = at.atZone(zone).toLocalDate();
        if (day.getYear() < MIN_YEAR) return;

        years.add(day.getYear());
        int[] counts = byDay.get(day);
        if (counts == null) {
            counts = new int[2];
            byDay.put(day, counts);
        }
        counts[slot]++;
    }
}
