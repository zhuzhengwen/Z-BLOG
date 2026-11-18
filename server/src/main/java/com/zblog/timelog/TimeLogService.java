package com.zblog.timelog;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.util.List;
import java.util.Objects;

@Service
@Transactional
public class TimeLogService {
    private static final long EARLIEST = 946684800000L; // 2000-01-01 UTC
    private static final long MAX_PERIOD = Duration.ofDays(33).toMillis();
    private static final RowMapper<Entry> ENTRY = (rs, row) -> {
        long end = rs.getLong("ended_at");
        Long endedAt = rs.wasNull() ? null : end;
        return new Entry(rs.getLong("id"), rs.getLong("project_id"), rs.getLong("started_at"),
                endedAt, rs.getString("tag"));
    };
    private static final String SELECT_ENTRIES = "SELECT id, project_id, started_at, ended_at, tag FROM time_entries";

    private final JdbcTemplate jdbc;

    public TimeLogService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Snapshot snapshot(String login, long from, long to) {
        long now = System.currentTimeMillis();
        if (from < EARLIEST || to <= from || to - from > MAX_PERIOD || to > now + MAX_PERIOD) {
            throw bad("查询范围须在 33 天以内");
        }
        long userId = lockAccount(login);
        // 归档的项目一起返回：它们不再出现在计时按钮里，但历史记录还挂在上面，
        // 统计和明细要靠这份清单把 projectId 翻成名字，少一个就显示成「未知项目」。
        // entries / totalMs 是「有史以来」的，不受查询窗口影响：项目页要据此决定
        // 这个项目能不能真删（只有一条记录都没有的才行），以及显示累计投入。
        List<Project> projects = jdbc.query(
                "SELECT p.id, p.name, p.sort_order, p.archived,"
                        + " (SELECT COUNT(*) FROM time_entries e WHERE e.user_id = p.user_id AND e.project_id = p.id) AS entries,"
                        + " (SELECT COALESCE(SUM(e.ended_at - e.started_at), 0) FROM time_entries e"
                        + "   WHERE e.user_id = p.user_id AND e.project_id = p.id AND e.ended_at IS NOT NULL) AS total_ms"
                        + " FROM time_projects p WHERE p.user_id = ? ORDER BY p.sort_order, p.id",
                (rs, row) -> new Project(rs.getLong("id"), rs.getString("name"),
                        rs.getInt("sort_order"), rs.getBoolean("archived"),
                        rs.getInt("entries"), rs.getLong("total_ms")), userId);
        List<Entry> entries = jdbc.query(SELECT_ENTRIES
                        + " WHERE user_id = ? AND started_at < ? AND ended_at > ? ORDER BY started_at DESC",
                ENTRY, userId, to, from);
        return new Snapshot(projects, entries, active(userId), System.currentTimeMillis());
    }

    public void addProject(String login, String rawName) {
        long userId = lockAccount(login);
        String name = text(rawName, true);
        checkUniqueName(userId, 0, name);
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM time_projects WHERE user_id = ?", Integer.class, userId);
        if (count >= 100) throw bad("最多可添加 100 个项目");
        Integer last = jdbc.queryForObject("SELECT COALESCE(MAX(sort_order), 0) FROM time_projects WHERE user_id = ?",
                Integer.class, userId);
        jdbc.update("INSERT INTO time_projects(user_id, name, sort_order) VALUES (?, ?, ?)", userId, name, last + 1);
    }

    /**
     * 归档 / 取消归档一个项目。
     *
     * 不用删除是因为 time_entries 的外键是 ON DELETE CASCADE —— 删项目会把那个项目下
     * 所有历史记录一起带走，而「这个项目我不用了」和「我要抹掉这段历史」完全是两件事。
     * 归档后项目从计时按钮里消失，统计里照旧算得出来。
     */
    public void archiveProject(String login, long id, boolean archived) {
        long userId = lockAccount(login);
        if (jdbc.update("UPDATE time_projects SET archived = ? WHERE user_id = ? AND id = ?", archived, userId, id) != 1) {
            throw missing("找不到这个项目");
        }
        if (archived) {
            // 正在计时的项目被归档，先把这段停掉，否则计时会一直挂在一个看不见的项目上
            Entry current = active(userId);
            if (current != null && current.projectId == id) {
                long now = System.currentTimeMillis();
                if (now > current.startedAt) {
                    jdbc.update("UPDATE time_entries SET ended_at = ? WHERE id = ? AND user_id = ?", now, current.id, userId);
                } else {
                    jdbc.update("DELETE FROM time_entries WHERE id = ? AND user_id = ?", current.id, userId);
                }
            }
        }
    }

    /**
     * 真删一个项目，只允许删「从来没记过时间」的 —— 多半是刚建错名字。
     * 有记录的一律走归档，避免一次误触抹掉几个月的历史。
     */
    public void deleteProject(String login, long id) {
        long userId = lockAccount(login);
        Integer used = jdbc.queryForObject("SELECT COUNT(*) FROM time_entries WHERE user_id = ? AND project_id = ?",
                Integer.class, userId, id);
        if (used > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "这个项目下已有时间记录，请改为归档");
        Integer total = jdbc.queryForObject("SELECT COUNT(*) FROM time_projects WHERE user_id = ?", Integer.class, userId);
        if (total <= 1) throw bad("至少保留一个项目");
        if (jdbc.update("DELETE FROM time_projects WHERE user_id = ? AND id = ?", userId, id) != 1) {
            throw missing("找不到这个项目");
        }
    }

    /**
     * 把项目挪上 / 挪下一位。
     *
     * 计时按钮是横着排的一行，顺序就是点击成本：每天都点的「上班」应该排第一。
     * 做成相邻交换而不是整份排序回传，是因为手机上拖拽排序既难做也难点。
     */
    public void moveProject(String login, long id, int delta) {
        long userId = lockAccount(login);
        if (delta != 1 && delta != -1) throw bad("只能上移或下移一位");
        List<Long> order = jdbc.queryForList(
                "SELECT id FROM time_projects WHERE user_id = ? ORDER BY sort_order, id", Long.class, userId);
        int at = order.indexOf(id);
        if (at < 0) throw missing("找不到这个项目");
        int to = at + delta;
        if (to < 0 || to >= order.size()) return;
        order.set(at, order.get(to));
        order.set(to, id);
        for (int i = 0; i < order.size(); i++) {
            jdbc.update("UPDATE time_projects SET sort_order = ? WHERE user_id = ? AND id = ?", i + 1, userId, order.get(i));
        }
    }

    public void renameProject(String login, long id, String rawName) {
        long userId = lockAccount(login);
        String name = text(rawName, true);
        checkUniqueName(userId, id, name);
        if (jdbc.update("UPDATE time_projects SET name = ? WHERE user_id = ? AND id = ?", name, userId, id) != 1) {
            throw missing("找不到这个项目");
        }
    }

    public void switchTimer(String login, TimerChange change) {
        long userId = lockAccount(login);
        Entry current = active(userId);
        Long currentId = current == null ? null : current.id;
        if (!Objects.equals(currentId, change.activeId)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "计时状态已更新，请查看当前记录后再操作");
        }
        String tag = text(change.tag, false);
        if (change.projectId != null) {
            requireProject(userId, change.projectId);
            if (jdbc.queryForObject("SELECT COUNT(*) FROM time_projects WHERE user_id = ? AND id = ? AND archived = TRUE",
                    Integer.class, userId, change.projectId) > 0) throw bad("这个项目已归档，无法开始计时");
            // 同一个项目重新点一下，过去是空操作；现在允许借此改标签，
            // 这样「正在干的事」变了（写代码 → 开会）不必先停再开。
            if (current != null && current.projectId == change.projectId) {
                jdbc.update("UPDATE time_entries SET tag = ? WHERE id = ? AND user_id = ?", tag, current.id, userId);
                return;
            }
        }
        long now = System.currentTimeMillis();
        if (current != null) {
            if (now <= current.startedAt) throw bad("计时刚开始，请稍后重试");
            jdbc.update("UPDATE time_entries SET ended_at = ? WHERE id = ? AND user_id = ?",
                    now, current.id, userId);
        }
        if (change.projectId != null) {
            jdbc.update("INSERT INTO time_entries(user_id, project_id, started_at, tag) VALUES (?, ?, ?, ?)",
                    userId, change.projectId, now, tag);
        }
    }

    /** 给正在跑的这段改标签。计时过程中想起来「这其实是在开会」，不该逼人先停表。 */
    public void tagActive(String login, String rawTag) {
        long userId = lockAccount(login);
        Entry current = active(userId);
        if (current == null) throw missing("当前没有正在计时的记录");
        jdbc.update("UPDATE time_entries SET tag = ? WHERE id = ? AND user_id = ?",
                text(rawTag, false), current.id, userId);
    }

    public void saveEntry(String login, long id, EntryInput input) {
        long userId = lockAccount(login);
        requireProject(userId, input.projectId);
        if (input.startedAt < EARLIEST || input.endedAt <= input.startedAt
                || input.endedAt > System.currentTimeMillis()) {
            throw bad("结束时间须晚于开始时间，且不能超过当前时间");
        }
        String tag = text(input.tag, false);
        Integer conflicts = jdbc.queryForObject("SELECT COUNT(*) FROM time_entries"
                        + " WHERE user_id = ? AND id <> ? AND started_at < ? AND (ended_at IS NULL OR ended_at > ?)",
                Integer.class, userId, id, input.endedAt, input.startedAt);
        if (conflicts > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "这段时间与另一条记录重叠，请调整时间");
        if (id == 0) {
            jdbc.update("INSERT INTO time_entries(user_id, project_id, started_at, ended_at, tag) VALUES (?, ?, ?, ?, ?)",
                    userId, input.projectId, input.startedAt, input.endedAt, tag);
        } else if (jdbc.update("UPDATE time_entries SET project_id = ?, started_at = ?, ended_at = ?, tag = ?"
                        + " WHERE user_id = ? AND id = ? AND ended_at IS NOT NULL",
                input.projectId, input.startedAt, input.endedAt, tag, userId, id) != 1) {
            throw missing("找不到这条已结束的记录");
        }
    }

    public void deleteEntry(String login, long id) {
        long userId = lockAccount(login);
        if (jdbc.update("DELETE FROM time_entries WHERE user_id = ? AND id = ? AND ended_at IS NOT NULL",
                userId, id) != 1) throw missing("找不到这条已结束的记录");
    }

    private Entry active(long userId) {
        return jdbc.query(SELECT_ENTRIES + " WHERE user_id = ? AND ended_at IS NULL",
                ENTRY, userId).stream().findFirst().orElse(null);
    }

    // 以账号行串行化计时和补记，两个设备无法同时开启或写入重叠记录。
    private long lockAccount(String login) {
        Long id = jdbc.queryForObject("SELECT id FROM users WHERE login = ? FOR UPDATE", Long.class, login);
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM time_projects WHERE user_id = ?", Integer.class, id);
        if (count == 0) {
            for (String name : new String[]{"上班", "通勤", "在家", "外出"}) {
                jdbc.update("INSERT INTO time_projects(user_id, name) VALUES (?, ?)", id, name);
            }
        }
        return id;
    }

    private void requireProject(long userId, long id) {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM time_projects WHERE user_id = ? AND id = ?",
                Integer.class, userId, id);
        if (count == 0) throw missing("找不到这个项目");
    }

    private void checkUniqueName(long userId, long excluded, String name) {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM time_projects WHERE user_id = ? AND id <> ? "
                + "AND LOWER(name) = LOWER(?)", Integer.class, userId, excluded, name);
        if (count > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "这个项目名已存在");
    }

    private String text(String raw, boolean required) {
        String value = raw == null ? "" : raw.trim();
        if (value.length() > 30 || (required && value.isEmpty())) {
            throw bad(required ? "项目名须为 1–30 个字" : "标签不能超过 30 个字");
        }
        return value;
    }

    private ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private ResponseStatusException missing(String message) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, message);
    }

    public static class TimerChange {
        public Long activeId;
        public Long projectId;
        public String tag;
    }

    public static class EntryInput {
        public long projectId;
        public long startedAt;
        public long endedAt;
        public String tag;
    }

    public static class Entry {
        public final long id, projectId, startedAt;
        public final Long endedAt;
        public final String tag;

        Entry(long id, long projectId, long startedAt, Long endedAt, String tag) {
            this.id = id;
            this.projectId = projectId;
            this.startedAt = startedAt;
            this.endedAt = endedAt;
            this.tag = tag;
        }
    }

    public static class Project {
        public final long id;
        public final String name;
        public final int sortOrder;
        public final boolean archived;
        /** 有史以来的记录条数与累计毫秒，和查询窗口无关 */
        public final int entries;
        public final long totalMs;

        Project(long id, String name, int sortOrder, boolean archived, int entries, long totalMs) {
            this.id = id;
            this.name = name;
            this.sortOrder = sortOrder;
            this.archived = archived;
            this.entries = entries;
            this.totalMs = totalMs;
        }
    }

    public static class Snapshot {
        public final List<Project> projects;
        public final List<Entry> entries;
        public final Entry active;
        public final long serverNow;

        Snapshot(List<Project> projects, List<Entry> entries, Entry active, long serverNow) {
            this.projects = projects;
            this.entries = entries;
            this.active = active;
            this.serverNow = serverNow;
        }
    }
}
