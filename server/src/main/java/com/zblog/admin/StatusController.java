package com.zblog.admin;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * 运行状态面板的数据源。
 *
 * 鉴权由 SecurityConfig 的 /api/admin/** → hasRole('ADMIN') 兜住，
 * 所以这里不必再判一次：主机指标只有站长看得到。
 *
 * 对外的存活探测是另一个口子（/api/health，公开、只回 up/down），
 * 给 Uptime Kuma 之类的探针用 —— 那条路上不暴露任何主机信息。
 */
@RestController
@RequestMapping("/api/admin")
public class StatusController {

    private final StatusService status;

    public StatusController(StatusService status) {
        this.status = status;
    }

    @GetMapping("/status")
    public Map<String, Object> status() {
        return status.snapshot();
    }
}
