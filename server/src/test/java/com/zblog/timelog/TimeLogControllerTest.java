package com.zblog.timelog;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zblog.account.Roles;
import com.zblog.domain.User;
import com.zblog.repo.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.UserRequestPostProcessor;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class TimeLogControllerTest {
    private static final String PATH = "/api/me/time-log";
    private static final long HOUR = 3600000;
    private static final String READER = "time-reader";
    private static final String OTHER = "time-other";

    @Autowired MockMvc mvc;
    @Autowired UserRepository users;
    @Autowired ObjectMapper json;

    @BeforeEach
    void createReaders() {
        for (String login : new String[]{READER, OTHER}) {
            User reader = new User();
            reader.setLogin(login);
            reader.setRole(Roles.READER);
            reader.setStatus(Roles.ACTIVE);
            reader.setPasswordHash("mock-session-only");
            reader.setOwner(false);
            users.save(reader);
        }
    }

    @Test
    void switchesAndStopsWithoutAcceptingStaleDeviceState() throws Exception {
        long now = System.currentTimeMillis();
        JsonNode initial = snapshot(READER, now - HOUR, now + HOUR);
        long work = initial.path("projects").get(0).path("id").asLong();
        long commute = initial.path("projects").get(1).path("id").asLong();
        mvc.perform(write(post(PATH + "/switch"), READER, "{\"projectId\":" + work + "}"))
                .andExpect(status().isNoContent());
        JsonNode active = snapshot(READER, now - HOUR, now + HOUR).path("active");
        assertThat(active.path("projectId").asLong()).isEqualTo(work);
        long workEntry = active.path("id").asLong();

        mvc.perform(write(post(PATH + "/switch"), READER, "{\"projectId\":" + commute + "}"))
                .andExpect(status().isConflict());
        mvc.perform(write(post(PATH + "/switch"), READER,
                        "{\"projectId\":" + commute + ",\"activeId\":" + workEntry + "}"))
                .andExpect(status().isNoContent());
        JsonNode switched = snapshot(READER, now - HOUR, now + HOUR);
        assertThat(switched.path("entries").get(0).path("endedAt").asLong())
                .isEqualTo(switched.path("active").path("startedAt").asLong());

        long commuteEntry = switched.path("active").path("id").asLong();
        mvc.perform(write(post(PATH + "/switch"), READER, "{\"activeId\":" + commuteEntry + "}"))
                .andExpect(status().isNoContent());
        assertThat(snapshot(READER, now - HOUR, now + HOUR).path("active").isNull()).isTrue();
        assertThat(snapshot(OTHER, now - HOUR, now + HOUR).path("entries").size()).isZero();
    }

    @Test
    void customProjectAndTaggedEntryCanBeEditedAndRemainPrivate() throws Exception {
        long now = System.currentTimeMillis();
        mvc.perform(write(post(PATH + "/projects"), READER, "{\"name\":\"健身\"}"))
                .andExpect(status().isNoContent());
        JsonNode projects = snapshot(READER, now - HOUR, now + HOUR).path("projects");
        assertThat(projects.size()).isEqualTo(5);
        long fitness = projects.get(4).path("id").asLong();
        mvc.perform(write(put(PATH + "/projects/" + fitness), READER, "{\"name\":\"锻炼\"}"))
                .andExpect(status().isNoContent());

        String entry = entry(fitness, now - 2 * HOUR, now - HOUR / 2, "跑步");
        mvc.perform(write(post(PATH + "/entries"), READER, entry)).andExpect(status().isNoContent());
        mvc.perform(write(post(PATH + "/entries"), READER, entry)).andExpect(status().isConflict());

        JsonNode entries = snapshot(READER, now - HOUR, now + HOUR).path("entries");
        assertThat(entries.size()).isEqualTo(1);
        JsonNode recorded = entries.get(0);
        assertThat(recorded.path("startedAt").asLong()).isEqualTo(now - 2 * HOUR);
        assertThat(recorded.path("tag").asText()).isEqualTo("跑步");
        long id = recorded.path("id").asLong();
        mvc.perform(write(put(PATH + "/entries/" + id), READER, entry(fitness, now - HOUR, now - 1, "拉伸")))
                .andExpect(status().isNoContent());
        mvc.perform(delete(PATH + "/entries/" + id).with(account(OTHER)).with(csrf()))
                .andExpect(status().isNotFound());
        mvc.perform(delete(PATH + "/entries/" + id).with(account(READER)).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(snapshot(READER, now - HOUR, now + HOUR).path("entries").size()).isZero();

        mvc.perform(get(PATH).param("from", String.valueOf(now - HOUR)).param("to", String.valueOf(now)))
                .andExpect(status().isUnauthorized());
    }

    private JsonNode snapshot(String login, long from, long to) throws Exception {
        byte[] body = mvc.perform(get(PATH).with(account(login))
                        .param("from", String.valueOf(from)).param("to", String.valueOf(to)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        return json.readTree(body);
    }

    private String entry(long project, long start, long end, String tag) throws Exception {
        return json.writeValueAsString(json.createObjectNode().put("projectId", project)
                .put("startedAt", start).put("endedAt", end).put("tag", tag));
    }

    private MockHttpServletRequestBuilder write(MockHttpServletRequestBuilder request, String login, String body) {
        return request.with(account(login)).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private UserRequestPostProcessor account(String login) {
        return user(login).roles("USER");
    }
}
