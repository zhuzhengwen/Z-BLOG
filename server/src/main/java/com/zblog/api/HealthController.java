package com.zblog.api;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 公开的存活探测，给机器外面的探针用（Uptime Kuma 等）。
 *
 * 和后台的 /api/admin/status 分开的理由：
 * - 这条是公开的，所以只回「活着没、数据库通不通」，不带版本号、不带主机指标，
 *   免得把内部情况摆在公网上。
 * - 探针要的是一个能判定成败的稳定契约：数据库不通时回 503，
 *   Kuma 这类工具直接按状态码就能判红，不用配关键字。
 *
 * 为什么连数据库：只探首页的话，「进程还在、数据库挂了」这种最难受的状态
 * 是探不出来的 —— 页面照样 200，点进去全是错。
 *
 * 公开端点每次都开一条连接会被人当放大器用，所以结果缓存几秒；
 * 探针一般 60s 一次，缓存对它没有影响。
 */
@RestController
@RequestMapping("/api")
public class HealthController {

    /** 缓存窗口：够挡住高频刷，又短到探针拿到的仍是「刚才」的状态 */
    private static final long CACHE_MS = 5000L;

    private final DataSource dataSource;

    private volatile long checkedAt;
    private volatile boolean dbUp;

    public HealthController(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        boolean up = dbUpCached();
        Map<String, Object> body = new LinkedHashMap<String, Object>();
        body.put("ok", Boolean.valueOf(up));   // 老调用方认这个字段，保留
        body.put("db", Boolean.valueOf(up));
        body.put("at", Long.valueOf(System.currentTimeMillis()));
        // 数据库不通 = 站点其实不可用，用 503 说出来，别用 200 粉饰
        return up ? ResponseEntity.ok(body)
                  : ResponseEntity.status(503).body(body);
    }

    private boolean dbUpCached() {
        long now = System.currentTimeMillis();
        if (now - checkedAt < CACHE_MS) return dbUp;
        boolean up = pingDb();
        dbUp = up;
        checkedAt = now;
        return up;
    }

    private boolean pingDb() {
        Connection c = null;
        try {
            c = dataSource.getConnection();
            Statement st = c.createStatement();
            ResultSet rs = st.executeQuery("SELECT 1");
            boolean ok = rs.next();
            rs.close();
            st.close();
            return ok;
        } catch (Exception e) {
            return false;
        } finally {
            if (c != null) try { c.close(); } catch (Exception ignored) { }
        }
    }
}
