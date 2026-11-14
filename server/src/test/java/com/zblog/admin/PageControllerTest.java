package com.zblog.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zblog.domain.User;
import com.zblog.repo.PageRepository;
import com.zblog.repo.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 搭建页面：权限、slug 规则、草稿可见性、layout 校验 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PageControllerTest {

    @Autowired MockMvc mvc;
    @Autowired PageRepository pages;
    @Autowired UserRepository users;
    @Autowired ObjectMapper json;

    @BeforeEach
    void seed() {
        // 迁移预置的首页草稿之外的页面清掉，保证用例之间互不影响
        pages.findAll().stream()
                .filter(p -> !"home".equals(p.getSlug()))
                .forEach(pages::delete);

        com.zblog.domain.Page home = pages.findBySlug("home").orElseThrow(IllegalStateException::new);
        home.setPublished(false);
        pages.save(home);

        if (!users.findFirstByOwnerTrue().isPresent()) {
            User owner = new User();
            owner.setLogin("zhuzhengwen");
            owner.setOwner(true);
            owner.setPasswordHash("$2a$10$notarealhash");
            users.save(owner);
        }
    }

    private String body(Map<String, Object> fields) throws Exception {
        return json.writeValueAsString(fields);
    }

    private Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new HashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    // ── 权限 ──────────────────────────────────────────────

    @Test
    @DisplayName("未登录：管理接口 401，前台只读接口开放")
    void authBoundary() throws Exception {
        mvc.perform(get("/api/admin/pages")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/admin/pages").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("slug", "hack", "title", "偷建的"))))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/site/pages")).andExpect(status().isOk());
        assertThat(pages.findBySlug("hack")).isNotPresent();
    }

    // ── 草稿可见性 ────────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("未发布的页面前台看不到，后台看得到")
    void draftPageHiddenFromPublic() throws Exception {
        // 迁移预置的首页默认是草稿
        mvc.perform(get("/api/admin/pages"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.slug=='home')]").exists());

        mvc.perform(get("/api/site/pages"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        mvc.perform(get("/api/site/pages/home")).andExpect(status().isNotFound());
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("关于我可从两端编辑，兼容旧正文并拒绝覆盖更新")
    void editsAboutWithoutOverwritingNewerContent() throws Exception {
        com.zblog.domain.Page about = new com.zblog.domain.Page();
        about.setSlug("about");
        about.setTitle("关于我");
        about.setLayout("[{\"type\":\"profile-card\"},{\"type\":\"markdown\",\"props\":{\"content\":\"旧正文\"}}]");
        pages.save(about);

        String previous = mvc.perform(get("/api/admin/pages/about"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.body").value("旧正文"))
                .andReturn().getResponse().getContentAsString();
        String revision = json.readTree(previous).get("updatedAt").asText();
        String published = mvc.perform(put("/api/admin/pages/about").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "你好", "body", "**新正文**", "updatedAt", revision))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.body").value("**新正文**"))
                .andReturn().getResponse().getContentAsString();

        mvc.perform(put("/api/admin/pages/about").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "旧标题", "body", "旧正文", "updatedAt", revision))))
                .andExpect(status().isConflict());
        mvc.perform(get("/api/site/pages/about"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.title").value("你好"));

        String newer = json.readTree(published).get("updatedAt").asText();
        mvc.perform(put("/api/admin/pages/about").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "你好", "body", "", "updatedAt", newer))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.body").isEmpty());
        assertThat(pages.findBySlug("about").get().getLayout()).contains("profile-card").doesNotContain("新正文");
        assertThat(pages.findBySlug("about").get().getPublished()).isTrue();
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("发布之后前台就能取到，区块原样返回")
    void publishMakesItVisible() throws Exception {
        Long id = pages.findBySlug("home").get().getId();
        String layout = "[{\"id\":\"b1\",\"type\":\"hero\",\"visible\":true,\"props\":{\"title\":\"你好\"}}]";

        mvc.perform(put("/api/admin/pages/" + id).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("slug", "home", "title", "首页",
                                "layout", layout, "published", true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blocks").value(1));

        mvc.perform(get("/api/site/pages/home"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.layout").value(layout));

        // 首页出现在 /api/site/config 里，前台据此判断要不要交给搭建器
        mvc.perform(get("/api/site/config"))
                .andExpect(jsonPath("$.pages[?(@.slug=='home')]").exists());
    }

    // ── slug 规则 ─────────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("slug 不合法：400；重复：409")
    void slugRules() throws Exception {
        mvc.perform(post("/api/admin/pages").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("slug", "关于 我", "title", "关于"))))
                .andExpect(status().isBadRequest());

        mvc.perform(post("/api/admin/pages").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("slug", "about-me", "title", "关于"))))
                .andExpect(status().isCreated());

        mvc.perform(post("/api/admin/pages").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("slug", "ABOUT-ME", "title", "又一个"))))
                .andExpect(status().isConflict());   // 大写会先归一化成小写
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("首页的 slug 不能改，页面也不能删")
    void homeIsProtected() throws Exception {
        Long id = pages.findBySlug("home").get().getId();

        mvc.perform(put("/api/admin/pages/" + id).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("slug", "index", "title", "首页"))))
                .andExpect(status().isBadRequest());

        mvc.perform(delete("/api/admin/pages/" + id).with(csrf()))
                .andExpect(status().isBadRequest());

        assertThat(pages.findBySlug("home")).isPresent();
    }

    // ── layout 校验 ───────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("layout 必须是 JSON 数组，坏数据一律 400")
    void layoutMustBeArray() throws Exception {
        Long id = pages.findBySlug("home").get().getId();

        mvc.perform(put("/api/admin/pages/" + id).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("slug", "home", "title", "首页", "layout", "{\"not\":\"array\"}"))))
                .andExpect(status().isBadRequest());

        mvc.perform(put("/api/admin/pages/" + id).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("slug", "home", "title", "首页", "layout", "这不是 JSON"))))
                .andExpect(status().isBadRequest());
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("服务端不认识区块类型，原样存下即可")
    void unknownBlockTypesArePassedThrough() throws Exception {
        Long id = pages.findBySlug("home").get().getId();
        // 区块类型定义在前端 js/blocks.js，后端不该也维护一份白名单
        String layout = "[{\"id\":\"x\",\"type\":\"某个未来才有的区块\",\"props\":{}}]";

        mvc.perform(put("/api/admin/pages/" + id).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("slug", "home", "title", "首页",
                                "layout", layout, "published", true))))
                .andExpect(status().isOk());

        mvc.perform(get("/api/site/pages/home"))
                .andExpect(jsonPath("$.layout").value(layout));
    }

    // ── 菜单指向页面 ──────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("菜单可以是 page 型，目标填页面地址")
    void menuCanPointToPage() throws Exception {
        mvc.perform(post("/api/admin/pages").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("slug", "about-me", "title", "关于", "published", true))))
                .andExpect(status().isCreated());

        mvc.perform(post("/api/admin/menus").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "关于", "kind", "page", "target", "about-me"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.kind").value("page"))
                .andExpect(jsonPath("$.target").value("about-me"));
    }
}
