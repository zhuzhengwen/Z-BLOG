package com.zblog.admin;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.sql.DataSource;
import java.io.File;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.lang.management.MemoryMXBean;
import java.lang.management.OperatingSystemMXBean;
import java.lang.management.RuntimeMXBean;
import java.lang.management.ThreadMXBean;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 运行状态采集：主机 + JVM + 数据库。
 *
 * 为什么自己写而不是上 actuator：actuator 的 /health 只回 UP/DOWN，要拿到
 * CPU、内存、磁盘这些得再开 metrics 端点，而那套端点的暴露面和鉴权又得单独
 * 配一遍。这里要的就固定是那十几个数，直接读 /proc 更省事，也不多一个依赖。
 *
 * 【这个类看不见的事】它跑在被监控的进程里，所以报不了「进程已经死了」。
 * 真正的宕机探测由机器上另跑的 Uptime Kuma 负责（见 deploy/ubuntu/uptime-kuma.sh）。
 *
 * 主机指标只在 Linux 上拿得到（读 /proc）。Windows 本地开发时那几项会是 null，
 * 前端按「—」显示，不当错误。
 */
@Service
public class StatusService {

    /** 采样间隔内的 CPU 忙闲差值要两次采样才算得出，存一下上次的读数 */
    private long[] lastCpuSample;

    private final DataSource dataSource;
    private final Path uploadRoot;
    private final String appVersion;

    public StatusService(DataSource dataSource,
                         @Value("${zblog.upload-dir:./uploads}") String uploadDir,
                         @Value("${zblog.version:2.0.0}") String appVersion) {
        this.dataSource = dataSource;
        this.uploadRoot = Paths.get(uploadDir).toAbsolutePath().normalize();
        this.appVersion = appVersion;
    }

    /** 一次性把面板要的都采上来。任何一块采集失败都不影响其它块。 */
    public Map<String, Object> snapshot() {
        Map<String, Object> out = new LinkedHashMap<String, Object>();
        out.put("at", System.currentTimeMillis());
        out.put("host", host());
        out.put("jvm", jvm());
        out.put("db", db());
        out.put("disk", disks());
        return out;
    }

    // ── 主机 ────────────────────────────────────────────────

    private Map<String, Object> host() {
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        OperatingSystemMXBean os = ManagementFactory.getOperatingSystemMXBean();
        m.put("os", os.getName() + " " + os.getVersion());
        m.put("arch", os.getArch());
        m.put("cpus", os.getAvailableProcessors());

        // 负载：Linux 上是 1 分钟平均值，拿不到时 JDK 回 -1
        double load = os.getSystemLoadAverage();
        m.put("load1", load < 0 ? null : Double.valueOf(round2(load)));

        m.put("uptimeSeconds", readUptimeSeconds());
        m.put("cpuBusyPercent", readCpuBusyPercent());

        Map<String, Long> mem = readMemInfo();
        if (mem != null) {
            long total = mem.containsKey("MemTotal") ? mem.get("MemTotal") : 0L;
            // MemAvailable 才是「还能拿来用的」；MemFree 不含可回收的缓存，会虚低
            Long avail = mem.get("MemAvailable");
            if (avail == null) avail = mem.get("MemFree");
            m.put("memTotalBytes", total);
            m.put("memAvailableBytes", avail == null ? null : avail);
            Map<String, Object> swap = new LinkedHashMap<String, Object>();
            swap.put("totalBytes", mem.get("SwapTotal"));
            swap.put("freeBytes", mem.get("SwapFree"));
            m.put("swap", swap);
        } else {
            m.put("memTotalBytes", null);
            m.put("memAvailableBytes", null);
            m.put("swap", null);
        }
        return m;
    }

    /** /proc/uptime 第一个数就是开机到现在的秒数 */
    private Long readUptimeSeconds() {
        String s = readFile("/proc/uptime");
        if (s == null) return null;
        try {
            String first = s.trim().split("\\s+")[0];
            return Long.valueOf((long) Double.parseDouble(first));
        } catch (RuntimeException e) {
            return null;
        }
    }

    /**
     * CPU 占用：/proc/stat 的第一行是各状态累计时钟数，本身是「开机以来」的总量，
     * 单次读没有意义。这里存住上次读数，用两次之间的差值算这一段时间的忙闲比。
     * 所以第一次调用必然返回 null —— 面板第二次刷新才有数，属预期。
     */
    private Double readCpuBusyPercent() {
        String s = readFile("/proc/stat");
        if (s == null) return null;
        try {
            String line = s.split("\n")[0];               // "cpu  user nice system idle iowait ..."
            String[] parts = line.trim().split("\\s+");
            long idle = 0L, total = 0L;
            for (int i = 1; i < parts.length; i++) {
                long v = Long.parseLong(parts[i]);
                total += v;
                if (i == 4 || i == 5) idle += v;          // idle + iowait
            }
            long[] prev = this.lastCpuSample;
            this.lastCpuSample = new long[]{ total, idle };
            if (prev == null) return null;
            long dTotal = total - prev[0];
            long dIdle = idle - prev[1];
            if (dTotal <= 0) return null;
            double busy = 100.0 * (dTotal - dIdle) / dTotal;
            return Double.valueOf(round2(Math.max(0, Math.min(100, busy))));
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** /proc/meminfo 的值单位是 kB，这里统一换算成字节 */
    private Map<String, Long> readMemInfo() {
        String s = readFile("/proc/meminfo");
        if (s == null) return null;
        Map<String, Long> m = new HashMap<String, Long>();
        String[] lines = s.split("\n");
        for (int i = 0; i < lines.length; i++) {
            String[] kv = lines[i].split(":");
            if (kv.length < 2) continue;
            String v = kv[1].trim().replace("kB", "").trim();
            try {
                m.put(kv[0].trim(), Long.valueOf(Long.parseLong(v) * 1024L));
            } catch (NumberFormatException ignored) {
                // 少数条目不是纯数字（如 HugePages 相关），跳过就好
            }
        }
        return m;
    }

    private String readFile(String path) {
        try {
            File f = new File(path);
            if (!f.isFile() || !f.canRead()) return null;   // 非 Linux 直接走这里
            return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null;
        }
    }

    // ── 磁盘 ────────────────────────────────────────────────

    /**
     * 只报两处：根分区（系统盘满了什么都跑不动）和上传目录所在分区
     * （图片一直往里塞，最先满的多半是它）。两者在同一分区时只报一条。
     */
    private List<Map<String, Object>> disks() {
        List<Map<String, Object>> out = new ArrayList<Map<String, Object>>();
        File root = new File(File.separator);
        out.add(diskOf("系统盘", root));

        File up = uploadRoot.toFile();
        // 目录还没建出来时往上找到第一个存在的祖先，照样能报所在分区
        while (up != null && !up.exists()) up = up.getParentFile();
        if (up != null) {
            Map<String, Object> d = diskOf("上传目录", up);
            Object rootTotal = out.get(0).get("totalBytes");
            // 同一个分区就别重复报了
            if (!String.valueOf(rootTotal).equals(String.valueOf(d.get("totalBytes")))
                    || !String.valueOf(out.get(0).get("freeBytes")).equals(String.valueOf(d.get("freeBytes")))) {
                out.add(d);
            }
        }
        return out;
    }

    private Map<String, Object> diskOf(String label, File f) {
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        m.put("label", label);
        m.put("path", f.getAbsolutePath());
        long total = f.getTotalSpace();
        long free = f.getUsableSpace();               // 可用（已扣掉给 root 预留的那部分）
        m.put("totalBytes", total);
        m.put("freeBytes", free);
        m.put("usedPercent", total > 0 ? Double.valueOf(round2(100.0 * (total - free) / total)) : null);
        return m;
    }

    // ── JVM ────────────────────────────────────────────────

    private Map<String, Object> jvm() {
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        RuntimeMXBean rt = ManagementFactory.getRuntimeMXBean();
        MemoryMXBean mem = ManagementFactory.getMemoryMXBean();
        ThreadMXBean th = ManagementFactory.getThreadMXBean();

        m.put("appVersion", appVersion);
        m.put("javaVersion", System.getProperty("java.version"));
        m.put("uptimeSeconds", rt.getUptime() / 1000L);
        m.put("startedAt", rt.getStartTime());
        m.put("heapUsedBytes", mem.getHeapMemoryUsage().getUsed());
        // 没设 -Xmx 时 max 可能是 -1，前端要能认出这种情况
        long heapMax = mem.getHeapMemoryUsage().getMax();
        m.put("heapMaxBytes", heapMax < 0 ? null : Long.valueOf(heapMax));
        m.put("nonHeapUsedBytes", mem.getNonHeapMemoryUsage().getUsed());
        m.put("threads", th.getThreadCount());
        m.put("threadsPeak", th.getPeakThreadCount());
        return m;
    }

    // ── 数据库 ──────────────────────────────────────────────

    /**
     * 连得上、多快、装了多少东西。
     * 失败不抛：数据库挂了正是最该在面板上看见的状态，不该让整个接口 500。
     */
    private Map<String, Object> db() {
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        long t0 = System.nanoTime();
        Connection c = null;
        try {
            c = dataSource.getConnection();
            Statement st = c.createStatement();
            ResultSet rs = st.executeQuery("SELECT 1");
            rs.next();
            rs.close();
            m.put("up", Boolean.TRUE);
            m.put("latencyMs", Long.valueOf((System.nanoTime() - t0) / 1000000L));
            m.put("product", c.getMetaData().getDatabaseProductName()
                    + " " + c.getMetaData().getDatabaseProductVersion());
            m.put("counts", counts(c));
        } catch (Exception e) {
            m.put("up", Boolean.FALSE);
            m.put("latencyMs", null);
            m.put("error", String.valueOf(e.getMessage()));
        } finally {
            if (c != null) try { c.close(); } catch (Exception ignored) { }
        }
        return m;
    }

    /** 几张主表的行数：数字突然归零比「连得上」更能说明出事了 */
    private Map<String, Object> counts(Connection c) {
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        String[][] tables = {
                { "posts", "posts" }, { "users", "users" },
                { "photos", "photos" }, { "comments", "comments" },
        };
        for (int i = 0; i < tables.length; i++) {
            Statement st = null;
            ResultSet rs = null;
            try {
                st = c.createStatement();
                rs = st.executeQuery("SELECT count(*) FROM " + tables[i][1]);
                m.put(tables[i][0], rs.next() ? Long.valueOf(rs.getLong(1)) : null);
            } catch (Exception e) {
                // 表不存在（迁移还没跑到）不该让整块统计消失，缺哪个就空哪个
                m.put(tables[i][0], null);
            } finally {
                if (rs != null) try { rs.close(); } catch (Exception ignored) { }
                if (st != null) try { st.close(); } catch (Exception ignored) { }
            }
        }
        return m;
    }

    private static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }
}
