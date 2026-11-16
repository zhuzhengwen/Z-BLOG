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
        List<Project> projects = jdbc.query("SELECT id, name FROM time_projects WHERE user_id = ? ORDER BY id",
                (rs, row) -> new Project(rs.getLong("id"), rs.getString("name")), userId);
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
        jdbc.update("INSERT INTO time_projects(user_id, name) VALUES (?, ?)", userId, name);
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
        if (change.projectId != null) {
            requireProject(userId, change.projectId);
            if (current != null && current.projectId == change.projectId) return;
        }
        long now = System.currentTimeMillis();
        if (current != null) {
            if (now <= current.startedAt) throw bad("计时刚开始，请稍后重试");
            jdbc.update("UPDATE time_entries SET ended_at = ? WHERE id = ? AND user_id = ?",
                    now, current.id, userId);
        }
        if (change.projectId != null) {
            jdbc.update("INSERT INTO time_entries(user_id, project_id, started_at) VALUES (?, ?, ?)",
                    userId, change.projectId, now);
        }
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

        Project(long id, String name) {
            this.id = id;
            this.name = name;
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
