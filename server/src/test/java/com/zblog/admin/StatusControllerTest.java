package com.zblog.admin;

import com.zblog.domain.User;
import com.zblog.repo.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 运行状态：权限边界 + 各块字段齐不齐 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class StatusControllerTest {

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;

    @BeforeEach
    void seed() {
        // AccountStatusFilter 每个请求都回库里查一次人，@WithMockUser 光有名字不够
        if (!users.findByLogin("zhuzhengwen").isPresent()) {
            User owner = new User();
            owner.setLogin("zhuzhengwen");
            owner.setName("Z");
            owner.setOwner(true);
            owner.setPasswordHash("$2a$10$notarealhash");
            users.save(owner);
        }
    }

    @Test
    @DisplayName("主机指标不对外：未登录拿不到运行状态")
    void anonymousBlocked() throws Exception {
        mvc.perform(get("/api/admin/status")).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("站长可读：主机 / JVM / 数据库 / 磁盘四块都在")
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    void ownerReadsSnapshot() throws Exception {
        mvc.perform(get("/api/admin/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.at").isNumber())
                // 主机：CPU 核数任何平台都拿得到；负载/内存在非 Linux 上可以是 null
                .andExpect(jsonPath("$.host.cpus").isNumber())
                .andExpect(jsonPath("$.host.os").isString())
                // JVM：这几个是 JDK 自带的，跨平台都有
                .andExpect(jsonPath("$.jvm.javaVersion").isString())
                .andExpect(jsonPath("$.jvm.uptimeSeconds").isNumber())
                .andExpect(jsonPath("$.jvm.heapUsedBytes").isNumber())
                .andExpect(jsonPath("$.jvm.threads").isNumber())
                // 数据库：测试跑在 H2 上，照样该是通的
                .andExpect(jsonPath("$.db.up").value(true))
                .andExpect(jsonPath("$.db.latencyMs").isNumber())
                .andExpect(jsonPath("$.db.counts.posts").isNumber())
                // 磁盘：至少报出系统盘
                .andExpect(jsonPath("$.disk[0].totalBytes").isNumber())
                .andExpect(jsonPath("$.disk[0].usedPercent").isNumber());
    }

    @Test
    @DisplayName("存活探测是公开的，且连了数据库——库通时 200，带 db:true")
    void healthIsPublic() throws Exception {
        mvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ok").value(true))
                .andExpect(jsonPath("$.db").value(true));
    }

    @Test
    @DisplayName("存活探测不泄露主机信息：只有 ok/db/at 三个字段")
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    void healthLeaksNothing() throws Exception {
        mvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.host").doesNotExist())
                .andExpect(jsonPath("$.jvm").doesNotExist())
                .andExpect(jsonPath("$.disk").doesNotExist())
                .andExpect(jsonPath("$.version").doesNotExist());
    }
}
