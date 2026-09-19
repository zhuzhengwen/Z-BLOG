package com.zblog.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zblog.domain.Label;
import com.zblog.domain.Menu;
import com.zblog.domain.Post;
import com.zblog.domain.User;
import com.zblog.repo.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 站点管理：菜单、标签、相册、个人信息 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AdminSiteControllerTest {

    @Autowired MockMvc mvc;
    @Autowired MenuRepository menus;
    @Autowired PhotoRepository photos;
    @Autowired PostRepository posts;
    @Autowired LabelRepository labels;
    @Autowired UserRepository users;
    @Autowired CommentRepository comments;
    @Autowired com.zblog.repo.AnnouncementRepository announcements;
    @Autowired PasswordEncoder encoder;
    @Autowired ObjectMapper json;

    @BeforeEach
    void seed() {
        announcements.deleteAll();
        photos.deleteAll();
        menus.deleteAll();
        comments.deleteAll();
        posts.deleteAll();
        labels.deleteAll();
        users.deleteAll();

        User owner = new User();
        owner.setLogin("zhuzhengwen");
        owner.setName("Z");
        owner.setOwner(true);
        owner.setPasswordHash(encoder.encode("secret123"));
        users.save(owner);

        Label article = new Label();
        article.setName("article");
        article.setColor("d73a49");
        labels.save(article);

        Post p = new Post();
        p.setNumber(7);
        p.setTitle("一篇文章");
        p.setBody("正文");
        p.setAuthor(owner);
        p.setCreatedAt(Instant.parse("2024-03-05T08:30:00Z"));
        p.setUpdatedAt(Instant.parse("2024-03-05T08:30:00Z"));
        p.setLabels(new LinkedHashSet<>(Arrays.asList(article)));
        posts.save(p);

        menus.save(menu("文章", "article", 10, true));
        menus.save(menu("相册", "image", 20, true));
    }

    private static Menu menu(String title, String target, int order, boolean visible) {
        Menu m = new Menu();
        m.setTitle(title);
        m.setKind("label");
        m.setTarget(target);
        m.setSortOrder(order);
        m.setVisible(visible);
        return m;
    }

    private String body(Map<String, Object> fields) throws Exception {
        return json.writeValueAsString(fields);
    }

    private Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new HashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    // ── 权限边界 ──────────────────────────────────────────

    @Test
    @DisplayName("未登录：管理接口 401，前台只读接口照常开放")
    void authBoundary() throws Exception {
        mvc.perform(get("/api/admin/menus")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/admin/profile")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/admin/menus").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "偷加的", "target", "x"))))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/site/menus")).andExpect(status().isOk());
        mvc.perform(get("/api/site/photos")).andExpect(status().isOk());
        mvc.perform(get("/api/site/config")).andExpect(status().isOk());

        assertThat(menus.count()).isEqualTo(2);
    }

    @Test
    @DisplayName("个人信息的公开视图不含密码哈希")
    void profileNeverLeaksHash() throws Exception {
        String res = mvc.perform(get("/api/site/profile"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();

        assertThat(res).doesNotContain("password");
        assertThat(res).doesNotContain("$2a$");
    }

    // ── 公告 ──────────────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("站长发公告，前台公开接口拿到最新的那条")
    void latestAnnouncementIsPublic() throws Exception {
        mvc.perform(post("/api/admin/announcements").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "旧公告", "body", "上个月的事"))))
                .andExpect(status().isCreated());
        mvc.perform(post("/api/admin/announcements").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "服务器迁移", "body", "周六凌晨停机一小时"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.authorName").value("Z"));

        // 前台只要一条：还挂着的里面最新的
        mvc.perform(get("/api/site/announcement"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.announcement.title").value("服务器迁移"))
                .andExpect(jsonPath("$.announcement.body").value("周六凌晨停机一小时"));

        mvc.perform(get("/api/admin/announcements"))
                .andExpect(jsonPath("$.length()").value(2));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("公告下架后前台就没有了，记录还在后台留着")
    void inactiveAnnouncementDisappearsFromFront() throws Exception {
        String created = mvc.perform(post("/api/admin/announcements").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "临时通知", "body", "内容"))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        Long id = json.readTree(created).get("id").asLong();

        mvc.perform(put("/api/admin/announcements/" + id).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "临时通知", "body", "内容", "active", false))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));

        // 全下架了：给 null 而不是 404，前台一个分支处理「没有公告」
        mvc.perform(get("/api/site/announcement"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.announcement").doesNotExist());
        assertThat(announcements.count()).isEqualTo(1);
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("公告到期后前台不再显示，后台仍看得到这条记录")
    void expiredAnnouncementDropsOffFront() throws Exception {
        mvc.perform(post("/api/admin/announcements").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "限时通知", "body", "三天后自动撤", "expiresInDays", 3))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.live").value(true));

        mvc.perform(get("/api/site/announcement"))
                .andExpect(jsonPath("$.announcement.title").value("限时通知"));

        // 把到期时间拨到过去：等同于「三天过去了」
        com.zblog.domain.Announcement a = announcements.findAll().get(0);
        a.setExpiresAt(Instant.now().minusSeconds(60));
        announcements.save(a);

        mvc.perform(get("/api/site/announcement"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.announcement").doesNotExist());

        // 记录还在，后台标成不再显示（active 仍是 true，是期限到了而不是被下架）
        mvc.perform(get("/api/admin/announcements"))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].active").value(true))
                .andExpect(jsonPath("$[0].live").value(false));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("不设期限的公告一直挂着；编辑时不传期限不会把它清掉")
    void openEndedAnnouncementStays() throws Exception {
        String created = mvc.perform(post("/api/admin/announcements").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "长期公告", "body", "一直挂着"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.expiresAt").value(""))
                .andReturn().getResponse().getContentAsString();
        Long id = json.readTree(created).get("id").asLong();

        // 先设 7 天，再只改文字（不传 expiresInDays）——期限必须留着
        mvc.perform(put("/api/admin/announcements/" + id).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "长期公告", "body", "改成七天", "expiresInDays", 7))))
                .andExpect(jsonPath("$.expiresAt").value(org.hamcrest.Matchers.not("")));

        mvc.perform(put("/api/admin/announcements/" + id).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "长期公告", "body", "只改了正文"))))
                .andExpect(jsonPath("$.expiresAt").value(org.hamcrest.Matchers.not("")))
                .andExpect(jsonPath("$.live").value(true));

        // 明确传 0 才是「改回不限期」
        mvc.perform(put("/api/admin/announcements/" + id).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "长期公告", "body", "不限期", "expiresInDays", 0))))
                .andExpect(jsonPath("$.expiresAt").value(""));

        mvc.perform(get("/api/site/announcement"))
                .andExpect(jsonPath("$.announcement.title").value("长期公告"));
    }

    @Test
    @DisplayName("公告的写接口只认站长：没登录一律 401")
    void announcementWriteNeedsOwner() throws Exception {
        mvc.perform(post("/api/admin/announcements").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "偷发的", "body", "x"))))
                .andExpect(status().isUnauthorized());
        assertThat(announcements.count()).isZero();

        // 读是公开的
        mvc.perform(get("/api/site/announcement")).andExpect(status().isOk());
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("公告标题为空：400")
    void announcementTitleRequired() throws Exception {
        mvc.perform(post("/api/admin/announcements").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "  ", "body", "正文"))))
                .andExpect(status().isBadRequest());
    }

    // ── 菜单 ──────────────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("新建菜单：颜色统一成不带 # 的六位十六进制")
    void createMenuNormalizesColor() throws Exception {
        mvc.perform(post("/api/admin/menus").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "随笔", "kind", "label",
                                "target", "note", "color", "#A1B2C3"))))
                .andExpect(status().isCreated())
                // 前端会自己拼 "#"，存成 "#A1B2C3" 就会渲染出 "##A1B2C3"
                .andExpect(jsonPath("$.color").value("a1b2c3"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("菜单缺名称或目标：400")
    void menuValidation() throws Exception {
        mvc.perform(post("/api/admin/menus").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "  ", "target", "note"))))
                .andExpect(status().isBadRequest());

        mvc.perform(post("/api/admin/menus").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "随笔", "target", ""))))
                .andExpect(status().isBadRequest());
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("隐藏的菜单不出现在前台接口里")
    void hiddenMenuStaysHidden() throws Exception {
        Long id = menus.findAllByOrderBySortOrderAscIdAsc().get(0).getId();

        mvc.perform(put("/api/admin/menus/" + id).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "文章", "kind", "label",
                                "target", "article", "visible", false))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.visible").value(false));

        // 后台照样看得到，前台不给
        mvc.perform(get("/api/admin/menus"))
                .andExpect(jsonPath("$.length()").value(2));
        mvc.perform(get("/api/site/menus"))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].title").value("相册"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("重排菜单：按传入的 id 顺序生效")
    void reorderMenus() throws Exception {
        Long first = menus.findAllByOrderBySortOrderAscIdAsc().get(0).getId();
        Long second = menus.findAllByOrderBySortOrderAscIdAsc().get(1).getId();

        mvc.perform(put("/api/admin/menus/order").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Arrays.asList(second, first))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].title").value("相册"))
                .andExpect(jsonPath("$[1].title").value("文章"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("删除菜单")
    void deleteMenu() throws Exception {
        Long id = menus.findAllByOrderBySortOrderAscIdAsc().get(0).getId();

        mvc.perform(delete("/api/admin/menus/" + id).with(csrf()))
                .andExpect(status().isOk());

        assertThat(menus.count()).isEqualTo(1);
    }

    // ── 标签 ──────────────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("标签列表带使用数")
    void labelDetailCountsPosts() throws Exception {
        mvc.perform(get("/api/admin/labels/detail"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("article"))
                .andExpect(jsonPath("$[0].posts").value(1));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("重名标签：409")
    void duplicateLabelRejected() throws Exception {
        mvc.perform(post("/api/admin/labels").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("name", "article"))))
                .andExpect(status().isConflict());
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("标签改名是原地修改，文章的关联不丢")
    void renameLabelKeepsPosts() throws Exception {
        Long id = labels.findByName("article").get().getId();

        mvc.perform(put("/api/admin/labels/" + id).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("name", "长文", "color", "28a745"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("长文"))
                .andExpect(jsonPath("$.posts").value(1));

        // 从公开接口看，那篇文章挂的就是改名后的标签
        mvc.perform(get("/api/posts/7"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.labels.length()").value(1))
                .andExpect(jsonPath("$.labels[0].name").value("长文"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("标签还在被文章使用时，不加 force 删不掉")
    void deleteUsedLabelNeedsForce() throws Exception {
        Long id = labels.findByName("article").get().getId();

        mvc.perform(delete("/api/admin/labels/" + id).with(csrf()))
                .andExpect(status().isConflict());
        assertThat(labels.count()).isEqualTo(1);

        mvc.perform(delete("/api/admin/labels/" + id).with(csrf()).param("force", "true"))
                .andExpect(status().isOk());

        // 关联行随之消失，文章本身还在
        assertThat(labels.count()).isZero();
        mvc.perform(get("/api/posts/7"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.labels.length()").value(0));
    }

    // ── 文章的菜单归属 ────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("文章可以显式挂到菜单下，不必靠标签")
    void assignPostToMenuWithoutLabel() throws Exception {
        Long photoMenu = menus.findAllByOrderBySortOrderAscIdAsc().get(1).getId();   // 「相册」，绑 image 标签

        // 这篇只有 article 标签，按老规则不该出现在「相册」下
        mvc.perform(put("/api/admin/posts/7").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "一篇文章", "body", "正文", "state", "open",
                                "labels", Arrays.asList("article"),
                                "menus", Arrays.asList(photoMenu)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.menus[0]").value(photoMenu))
                .andExpect(jsonPath("$.menuTitles[0]").value("相册"));

        // 显式挂上之后就出现了
        mvc.perform(get("/api/posts").param("menu", String.valueOf(photoMenu)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].number").value(7));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("没挂菜单的老文章，仍然靠标签出现在对应菜单下")
    void labelStillImpliesMenu() throws Exception {
        Long articleMenu = menus.findAllByOrderBySortOrderAscIdAsc().get(0).getId();  // 「文章」，绑 article 标签
        Long photoMenu = menus.findAllByOrderBySortOrderAscIdAsc().get(1).getId();

        // #7 带 article 标签、没挂任何菜单
        mvc.perform(get("/api/admin/posts/7"))
                .andExpect(jsonPath("$.menus.length()").value(0));

        // 并集语义：标签这条路径依然通
        mvc.perform(get("/api/posts").param("menu", String.valueOf(articleMenu)))
                .andExpect(jsonPath("$.items.length()").value(1));

        // 既没挂、标签也不匹配的菜单下就查不到
        mvc.perform(get("/api/posts").param("menu", String.valueOf(photoMenu)))
                .andExpect(jsonPath("$.items.length()").value(0));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("菜单删掉后，文章不受影响，menu 参数退化成不筛选")
    void deletingMenuKeepsPosts() throws Exception {
        Long photoMenu = menus.findAllByOrderBySortOrderAscIdAsc().get(1).getId();

        mvc.perform(put("/api/admin/posts/7").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "一篇文章", "body", "正文", "state", "open",
                                "labels", Arrays.asList("article"),
                                "menus", Arrays.asList(photoMenu)))))
                .andExpect(status().isOk());

        mvc.perform(delete("/api/admin/menus/" + photoMenu).with(csrf()))
                .andExpect(status().isOk());

        // 关联行随菜单一起消失，文章还在
        assertThat(posts.findByNumber(7)).isPresent();
        mvc.perform(get("/api/admin/posts/7"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.menus.length()").value(0));

        // 前端可能还拿着旧 id（缓存页面、收藏链接），这时不筛选好过给个空列表
        mvc.perform(get("/api/posts").param("menu", String.valueOf(photoMenu)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("传不存在的菜单 id：忽略，不报错也不写脏数据")
    void unknownMenuIdIgnored() throws Exception {
        mvc.perform(put("/api/admin/posts/7").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "一篇文章", "body", "正文", "state", "open",
                                "labels", Arrays.asList("article"),
                                "menus", Arrays.asList(999999L)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.menus.length()").value(0));
    }

    @Test
    @DisplayName("menu 是普通查询参数，total 用来统计条数")
    void listAcceptsMenuParam() throws Exception {
        Long articleMenu = menus.findAllByOrderBySortOrderAscIdAsc().get(0).getId();

        // 以前这里传的是 GitHub 那套查询语法：q=repo:owner/name is:issue menu:12，
        // 服务端还得写个解析器把限定符拆出来。现在就是三个查询参数。
        mvc.perform(get("/api/posts").param("menu", String.valueOf(articleMenu)).param("perPage", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1));

        Long photoMenu = menus.findAllByOrderBySortOrderAscIdAsc().get(1).getId();
        mvc.perform(get("/api/posts").param("menu", String.valueOf(photoMenu)).param("perPage", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(0));
    }

    // ── 相册 ──────────────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("上传即入库，并按相册筛选")
    void uploadCreatesPhoto() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "海边.jpg", "image/jpeg", new byte[]{1, 2, 3});

        mvc.perform(multipart("/api/admin/photos/upload").file(file).with(csrf())
                        .param("title", "海边")
                        .param("album", "旅行"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.album").value("旅行"))
                .andExpect(jsonPath("$.url").value(org.hamcrest.Matchers.startsWith("/uploads/")));

        mvc.perform(get("/api/admin/photos").param("album", "旅行"))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.albums[0]").value("旅行"));

        mvc.perform(get("/api/admin/photos").param("album", "不存在的相册"))
                .andExpect(jsonPath("$.items.length()").value(0));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("不填标题就用原始文件名；上传人记的是站长，不是「已注销」")
    void uploadFallsBackToFileNameAndRecordsOwner() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "IMG_2034.jpg", "image/jpeg", new byte[]{1, 2, 3});

        // App 的相册上传没有「标题」这一栏，就是这么传的
        mvc.perform(multipart("/api/admin/photos/upload").file(file).with(csrf())
                        .param("album", "随手拍"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("IMG_2034"))
                .andExpect(jsonPath("$.ownerName").value("Z"))
                .andExpect(jsonPath("$.ownerLogin").value("zhuzhengwen"));

        mvc.perform(get("/api/admin/photos").param("album", "随手拍"))
                .andExpect(jsonPath("$.items[0].title").value("IMG_2034"))
                .andExpect(jsonPath("$.items[0].ownerName").value("Z"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("没有归属的老照片，上传人给空串而不是「已注销」")
    void unownedPhotoHasBlankOwnerName() throws Exception {
        com.zblog.domain.Photo old = new com.zblog.domain.Photo();
        old.setUrl("/uploads/old.jpg");
        old.setAlbum("历史");
        old.setCreatedAt(java.time.Instant.now());
        old.setOwner(null);                 // V7 之前的照片就是这样
        photos.save(old);

        mvc.perform(get("/api/admin/photos").param("album", "历史"))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].ownerName").value(""));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("关掉图片同步到相册后保存文章，正文里那张图的照片记录被清掉")
    void turningOffSyncCleansPhotos() throws Exception {
        mvc.perform(post("/api/admin/photos").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("url", "/uploads/海边.png"))))
                .andExpect(status().isCreated());
        assertThat(photos.count()).isEqualTo(1);

        mvc.perform(put("/api/admin/posts/7").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "一篇文章",
                                "body", "看这图：![](/uploads/海边.png)",
                                "state", "open", "syncPhotos", false,
                                "labels", Arrays.asList("article")))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.syncPhotos").value(false));

        // 关掉开关后保存，当初入库的照片记录跟着消失
        assertThat(photos.count()).isZero();
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("关掉同步时，别的文章还在用的图不会被误删")
    void cleanupSkipsPhotoUsedByAnotherPost() throws Exception {
        mvc.perform(post("/api/admin/photos").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("url", "/uploads/shared.png"))))
                .andExpect(status().isCreated());

        // 另一篇文章带着同一张图，且开着同步
        mvc.perform(post("/api/admin/posts").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "引用同一张图",
                                "body", "![](/uploads/shared.png)",
                                "state", "open", "syncPhotos", true,
                                "labels", Arrays.asList("article")))))
                .andExpect(status().isCreated());

        // 这篇关掉同步，照片记录不能被删 —— 那篇还在相册里展示它
        mvc.perform(put("/api/admin/posts/7").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "一篇文章",
                                "body", "![](/uploads/shared.png)",
                                "state", "open", "syncPhotos", false,
                                "labels", Arrays.asList("article")))))
                .andExpect(status().isOk());

        assertThat(photos.count()).isEqualTo(1);
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("开着同步时保存文章，照片记录不受影响")
    void syncingOnKeepsPhotos() throws Exception {
        mvc.perform(post("/api/admin/photos").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("url", "/uploads/keep.png"))))
                .andExpect(status().isCreated());

        mvc.perform(put("/api/admin/posts/7").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "一篇文章",
                                "body", "![](/uploads/keep.png)",
                                "state", "open",
                                "labels", Arrays.asList("article")))))
                .andExpect(status().isOk());

        assertThat(photos.count()).isEqualTo(1);
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("开着同步保存文章，正文里没入过库的站内图会补上照片记录")
    void syncingOnBackfillsPhotos() throws Exception {
        // 上传时开关是关的（或者当初上传过又在图片管理里删掉了）：photos 表里没有这张图
        assertThat(photos.count()).isZero();

        mvc.perform(put("/api/admin/posts/7").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "一篇文章",
                                "body", "![](/uploads/补上.png)",
                                "state", "open", "syncPhotos", true,
                                "labels", Arrays.asList("article")))))
                .andExpect(status().isOk());

        assertThat(photos.count()).isEqualTo(1);
        mvc.perform(get("/api/admin/photos"))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].url").value("/uploads/补上.png"));

        // 再保存一次不会重复建记录
        mvc.perform(put("/api/admin/posts/7").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "一篇文章",
                                "body", "![](/uploads/补上.png)",
                                "state", "open", "syncPhotos", true,
                                "labels", Arrays.asList("article")))))
                .andExpect(status().isOk());
        assertThat(photos.count()).isEqualTo(1);
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("文章列表带上作者头像；没设头像给空串（前端回落到首字母块）")
    void postListCarriesAuthorAvatar() throws Exception {
        mvc.perform(get("/api/admin/posts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].authorAvatarUrl").value(""));

        com.zblog.domain.User owner = users.findByLogin("zhuzhengwen").orElseThrow(AssertionError::new);
        owner.setAvatarUrl("/uploads/ava.png");
        users.save(owner);

        mvc.perform(get("/api/admin/posts"))
                .andExpect(jsonPath("$.items[0].authorAvatarUrl").value("/uploads/ava.png"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("编辑器上传且开着同步：拿原始文件名当标题，不是「未命名」")
    void editorUploadTitlesPhotoByFileName() throws Exception {
        MockMultipartFile png = new MockMultipartFile(
                "file", "海边的下午.png", "image/png", new byte[]{(byte) 0x89, 'P', 'N', 'G'});

        mvc.perform(multipart("/api/admin/upload").file(png).with(csrf())
                        .param("addToAlbum", "true"))
                .andExpect(status().isOk());

        mvc.perform(get("/api/admin/photos"))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].title").value("海边的下午"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("同步开关关掉再打开，照片记录还是一条，不会多出一张一样的")
    void togglingSyncOffAndOnKeepsOneRecord() throws Exception {
        String article = body(map("title", "一篇文章",
                "body", "![](/uploads/反复.png)",
                "state", "open", "syncPhotos", true,
                "labels", Arrays.asList("article")));
        String articleOff = body(map("title", "一篇文章",
                "body", "![](/uploads/反复.png)",
                "state", "open", "syncPhotos", false,
                "labels", Arrays.asList("article")));

        mvc.perform(put("/api/admin/posts/7").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(article))
                .andExpect(status().isOk());
        assertThat(photos.count()).isEqualTo(1);

        mvc.perform(put("/api/admin/posts/7").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(articleOff))
                .andExpect(status().isOk());
        assertThat(photos.count()).isZero();

        mvc.perform(put("/api/admin/posts/7").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(article))
                .andExpect(status().isOk());
        assertThat(photos.count()).isEqualTo(1);
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("回填只管站内上传的图，外链不进图片管理")
    void backfillSkipsExternalImages() throws Exception {
        mvc.perform(put("/api/admin/posts/7").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "一篇文章",
                                "body", "![](https://example.com/外链.png)",
                                "state", "open", "syncPhotos", true,
                                "labels", Arrays.asList("article")))))
                .andExpect(status().isOk());

        assertThat(photos.count()).isZero();
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("拍摄日期接受 yyyy-MM-dd，乱填则 400")
    void photoTakenAtParsing() throws Exception {
        mvc.perform(post("/api/admin/photos").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("url", "/uploads/a.png", "takenAt", "2025-06-01"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.takenAt").value("2025-06-01T00:00:00Z"));

        mvc.perform(post("/api/admin/photos").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("url", "/uploads/b.png", "takenAt", "去年夏天"))))
                .andExpect(status().isBadRequest());
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("没有图片地址：400")
    void photoUrlRequired() throws Exception {
        mvc.perform(post("/api/admin/photos").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("title", "只有标题"))))
                .andExpect(status().isBadRequest());
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("删除照片")
    void deletePhoto() throws Exception {
        String res = mvc.perform(post("/api/admin/photos").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("url", "/uploads/a.png"))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();

        int id = com.jayway.jsonpath.JsonPath.read(res, "$.id");

        mvc.perform(delete("/api/admin/photos/" + id).with(csrf()))
                .andExpect(status().isOk());
        assertThat(photos.count()).isZero();
    }

    // ── 个人信息 ──────────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("改个人信息后，公开的 /api/site/profile 立刻跟着变")
    void profileUpdateReflectsInPublicApi() throws Exception {
        mvc.perform(put("/api/admin/profile").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("name", "朱正文", "bio", "写点东西",
                                "location", "杭州", "blog", "https://example.com"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("朱正文"));

        mvc.perform(get("/api/site/profile"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("朱正文"))
                .andExpect(jsonPath("$.bio").value("写点东西"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("头像地址自带查询串，前端拼 &s=40 才不会拼坏")
    void avatarKeepsQueryString() throws Exception {
        mvc.perform(put("/api/admin/profile").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("avatarUrl", "https://cdn.example.com/me.png"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.avatarUrl").value("https://cdn.example.com/me.png?v=1"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("改密码：当前密码不对或新密码太短都会被拒")
    void passwordChangeRules() throws Exception {
        mvc.perform(put("/api/admin/profile").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("currentPassword", "猜错了", "newPassword", "brandnew1"))))
                .andExpect(status().isBadRequest());

        mvc.perform(put("/api/admin/profile").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("currentPassword", "secret123", "newPassword", "123"))))
                .andExpect(status().isBadRequest());

        // 两次失败都不该改动哈希
        assertThat(encoder.matches("secret123", users.findFirstByOwnerTrue().get().getPasswordHash())).isTrue();

        mvc.perform(put("/api/admin/profile").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("currentPassword", "secret123", "newPassword", "brandnew1"))))
                .andExpect(status().isOk());

        assertThat(encoder.matches("brandnew1", users.findFirstByOwnerTrue().get().getPasswordHash())).isTrue();
    }

    // ── 备案信息 ────────────────────────────────────────────

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("备案信息：存下来后公开接口读得到，编号只留数字")
    void beianRoundTrip() throws Exception {
        mvc.perform(put("/api/admin/beian").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map(
                                "icp", "  浙ICP备12345678号-1 ",
                                "police", "浙公网安备 33010402000001号",
                                // 站长很可能连汉字一起粘进来，那样拼出的查询链接是打不开的
                                "policeCode", "浙公网安备33010402000001号"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.icp").value("浙ICP备12345678号-1"))
                .andExpect(jsonPath("$.policeCode").value("33010402000001"));

        // 前台页脚读的是 /api/site/config，不是后台那个接口
        mvc.perform(get("/api/site/config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.beian.icp").value("浙ICP备12345678号-1"))
                .andExpect(jsonPath("$.beian.police").value("浙公网安备 33010402000001号"));
    }

    @Test
    @WithMockUser(username = "zhuzhengwen", roles = "ADMIN")
    @DisplayName("备案信息：没传的字段保持原样，传空字符串才是清空")
    void beianPartialUpdate() throws Exception {
        mvc.perform(put("/api/admin/beian").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("icp", "沪ICP备1号", "police", "沪公网安备2号"))))
                .andExpect(status().isOk());

        // 只改 icp，police 不该被抹掉
        mvc.perform(put("/api/admin/beian").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("icp", "沪ICP备9号"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.icp").value("沪ICP备9号"))
                .andExpect(jsonPath("$.police").value("沪公网安备2号"));

        mvc.perform(put("/api/admin/beian").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("police", ""))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.police").value(""));
    }

    @Test
    @DisplayName("备案信息：没登录改不了")
    void beianNeedsOwner() throws Exception {
        mvc.perform(put("/api/admin/beian").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(map("icp", "谁都能改？"))))
                .andExpect(status().isUnauthorized());
    }
}
