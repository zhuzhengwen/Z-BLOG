package com.zblog.family;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jayway.jsonpath.JsonPath;
import com.zblog.account.Roles;
import com.zblog.domain.User;
import com.zblog.repo.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "zblog.family-photo-dir=target/family-test-uploads",
        "spring.datasource.url=jdbc:h2:mem:zblog-family;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"
})
class FamilyControllerTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate db;

    @BeforeEach
    void seed() {
        for (String table : Arrays.asList("family_events", "family_item_photos", "family_items", "family_purchase_lines",
                "family_purchase_requests", "family_photos", "family_categories", "family_members", "family_households"))
            db.update("DELETE FROM " + table);
        for (String login : Arrays.asList("famalice", "fambob", "famcharlie"))
            users.findByLogin(login).ifPresent(users::delete);
        user("famalice"); user("fambob"); user("famcharlie");
    }

    private void user(String login) {
        User u = new User();
        u.setLogin(login); u.setName(login); u.setPasswordHash("$2a$10$notarealhash");
        u.setStatus(Roles.ACTIVE); u.setRole(Roles.READER); u.setOwner(false);
        users.save(u);
    }

    private MockHttpServletRequestBuilder as(String login, MockHttpServletRequestBuilder builder) {
        return builder.with(SecurityMockMvcRequestPostProcessors.user(login).roles("USER")).with(csrf());
    }

    private String send(String login, String path, Object body) throws Exception {
        return mvc.perform(as(login, post(path)).contentType("application/json").content(json.writeValueAsBytes(body)))
                .andReturn().getResponse().getContentAsString();
    }

    private Map<String, Object> body(Object... pairs) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) result.put((String) pairs[i], pairs[i + 1]);
        return result;
    }

    private long number(String json, String path) { return ((Number) JsonPath.read(json, path)).longValue(); }

    private long create(String login) throws Exception {
        return number(send(login, "/api/family", body("name", login + " 的家")), "$.membership.householdId");
    }

    private long firstCategory(String login) throws Exception {
        String res = mvc.perform(as(login, get("/api/family"))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return number(res, "$.categories[1].id");
    }

    private long upload(String login) throws Exception {
        BufferedImage image = new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(image, "png", bytes);
        MockMultipartFile file = new MockMultipartFile("file", "item.png", "image/png", bytes.toByteArray());
        String res = mvc.perform(as(login, multipart("/api/family/photos").file(file)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return number(res, "$.id");
    }

    @Test
    void wardrobeSharesPhotosAndOutfitsOnlyWithActiveFamilyMembers() throws Exception {
        final String wardrobe = "/api/family/wardrobe";
        mvc.perform(get(wardrobe)).andExpect(status().isUnauthorized());
        create("famalice");
        create("famcharlie");
        send("famalice", "/api/family/members/invite", body("login", "fambob"));

        long shoes = number(send("famalice", wardrobe + "/garments", body("name", "运动鞋", "category", "鞋子")), "$.id");
        BufferedImage image = new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(image, "png", bytes);
        MockMultipartFile file = new MockMultipartFile("file", "socks.png", "image/png", bytes.toByteArray());
        String saved = mvc.perform(as("famalice", multipart(wardrobe + "/garments").file(file)
                        .param("details", json.writeValueAsString(body("name", "白袜", "category", "袜子")))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        long socks = number(saved, "$.id");
        long photo = number(saved, "$.photoId");
        long outfit = number(send("famalice", wardrobe + "/outfits",
                body("name", "日常运动", "garmentIds", Arrays.asList(shoes, socks))), "$.id");

        mvc.perform(as("fambob", get(wardrobe))).andExpect(status().isOk())
                .andExpect(jsonPath("$.membership.status").value("invited"))
                .andExpect(jsonPath("$.garments").isEmpty());
        mvc.perform(as("fambob", get("/api/family/photos/" + photo))).andExpect(status().isForbidden());
        send("fambob", "/api/family/members/accept", body());
        mvc.perform(as("fambob", get(wardrobe))).andExpect(status().isOk())
                .andExpect(jsonPath("$.garments.length()").value(2))
                .andExpect(jsonPath("$.outfits[0].garmentIds[0]").value((int) shoes))
                .andExpect(jsonPath("$.outfits[0].garmentIds[1]").value((int) socks));
        mvc.perform(as("fambob", get("/api/family/photos/" + photo))).andExpect(status().isOk());
        mvc.perform(as("famcharlie", get(wardrobe))).andExpect(status().isOk())
                .andExpect(jsonPath("$.garments").isEmpty())
                .andExpect(jsonPath("$.outfits").isEmpty());
        mvc.perform(as("famcharlie", get("/api/family/photos/" + photo))).andExpect(status().isNotFound());
        mvc.perform(as("famcharlie", post(wardrobe + "/outfits")).contentType("application/json")
                        .content(json.writeValueAsBytes(body("name", "不属于本家庭", "garmentIds", Arrays.asList(shoes, socks)))))
                .andExpect(status().isBadRequest());
        mvc.perform(as("famalice", post("/api/family/items")).contentType("application/json")
                        .content(json.writeValueAsBytes(body("name", "白袜", "categoryId", firstCategory("famalice"),
                                "quantity", 1, "source", "existing", "photoIds", Collections.singletonList(photo)))))
                .andExpect(status().isBadRequest());
        String replaced = mvc.perform(as("fambob", multipart(wardrobe + "/garments").file(file)
                        .param("details", json.writeValueAsString(body("id", socks, "name", "白袜", "category", "袜子")))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        long replacement = number(replaced, "$.photoId");
        assertThat(replacement).isNotEqualTo(photo);
        mvc.perform(as("famalice", get("/api/family/photos/" + photo))).andExpect(status().isNotFound());
        mvc.perform(as("famalice", get("/api/family/photos/" + replacement))).andExpect(status().isOk());

        mvc.perform(as("fambob", delete(wardrobe + "/garments/" + socks))).andExpect(status().isNoContent());
        mvc.perform(as("famalice", get("/api/family/photos/" + replacement))).andExpect(status().isNotFound());
        mvc.perform(as("famalice", get(wardrobe))).andExpect(status().isOk())
                .andExpect(jsonPath("$.outfits[0].id").value((int) outfit))
                .andExpect(jsonPath("$.outfits[0].garmentIds.length()").value(1));
    }

    @Test
    void photoRequiredAndOtherHouseholdCannotReadItemOrPhoto() throws Exception {
        mvc.perform(get("/api/family")).andExpect(status().isUnauthorized());
        create("famalice");
        long category = firstCategory("famalice");
        Map<String, Object> item = body("name", "外套", "categoryId", category, "quantity", 1,
                "source", "existing", "actualCost", 299.5, "photoIds", Collections.emptyList());
        mvc.perform(as("famalice", post("/api/family/items")).contentType("application/json").content(json.writeValueAsBytes(item)))
                .andExpect(status().isBadRequest());

        long photo = upload("famalice");
        item.put("photoIds", Collections.singletonList(photo));
        String saved = send("famalice", "/api/family/items", item);
        long itemId = number(saved, "$.id");
        assertThat(number(saved, "$.photoIds[0]")).isEqualTo(photo);
        assertThat(JsonPath.<Number>read(saved, "$.actualCost").doubleValue()).isEqualTo(299.5);
        mvc.perform(as("famalice", get("/api/family/photos/" + photo))).andExpect(status().isOk());

        create("famcharlie");
        mvc.perform(as("famcharlie", get("/api/family/items/" + itemId))).andExpect(status().isNotFound());
        mvc.perform(as("famcharlie", get("/api/family/photos/" + photo))).andExpect(status().isNotFound());

        String deleted = send("famalice", "/api/family/items/" + itemId + "/delete", body("reason", "damaged"));
        assertThat(JsonPath.<String>read(deleted, "$.status")).isEqualTo("deleted");
        String history = mvc.perform(as("famalice", get("/api/family/items").param("deleted", "true")))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(number(history, "$.items[0].id")).isEqualTo(itemId);
        String report = mvc.perform(as("famalice", get("/api/family/reports"))).andReturn().getResponse().getContentAsString();
        assertThat(number(report, "$.activeItems")).isZero();
    }

    @Test
    void otherAdultMustApproveBeforePhotoReceiptAndCannotReceiveTwice() throws Exception {
        create("famalice");
        send("famalice", "/api/family/members/invite", body("login", "fambob"));
        send("fambob", "/api/family/members/accept", Collections.emptyMap());
        long category = firstCategory("famalice");
        String request = send("famalice", "/api/family/purchases", body("reason", "孩子学习", "lines", Collections.singletonList(
                body("name", "台灯", "categoryId", category, "quantity", 1, "estimatedCost", 189))));
        long requestId = number(request, "$.id"), lineId = number(request, "$.lines[0].id");
        mvc.perform(as("famalice", post("/api/family/purchases/" + requestId + "/decision"))
                .contentType("application/json").content(json.writeValueAsBytes(body("approve", true))))
                .andExpect(status().isForbidden());
        String approved = send("fambob", "/api/family/purchases/" + requestId + "/decision", body("approve", true));
        assertThat(JsonPath.<String>read(approved, "$.status")).isEqualTo("approved");

        long photo = upload("famalice");
        Map<String, Object> intake = body("name", "台灯", "categoryId", category, "quantity", 1,
                "source", "purchase", "purchaseLineId", lineId, "actualCost", 180,
                "photoIds", Collections.singletonList(photo));
        String item = send("famalice", "/api/family/items", intake);
        long itemId = number(item, "$.id");
        intake.put("photoIds", Collections.singletonList(upload("famalice")));
        mvc.perform(as("famalice", post("/api/family/items")).contentType("application/json").content(json.writeValueAsBytes(intake)))
                .andExpect(status().isConflict());
        String report = mvc.perform(as("famalice", get("/api/family/reports"))).andReturn().getResponse().getContentAsString();
        assertThat(number(report, "$.activeItems")).isEqualTo(1);

        send("famalice", "/api/family/items/" + itemId + "/delete", body("reason", "mistake"));
        String reopened = mvc.perform(as("famalice", get("/api/family/purchases")))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<String>read(reopened, "$[0].status")).isEqualTo("approved");
        String after = mvc.perform(as("famalice", get("/api/family/reports"))).andReturn().getResponse().getContentAsString();
        assertThat(number(after, "$.activeItems")).isZero();
        assertThat(JsonPath.<Object>read(after, "$.monthlyCost")).asList().isEmpty();
    }
}
