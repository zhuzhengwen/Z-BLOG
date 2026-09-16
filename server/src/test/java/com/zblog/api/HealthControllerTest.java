package com.zblog.api;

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

/** 存活探测：公开可读、真的连了数据库、不泄露内部信息 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class HealthControllerTest {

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
