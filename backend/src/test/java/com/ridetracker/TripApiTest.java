package com.ridetracker;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:test;DB_CLOSE_DELAY=-1",
        "app.username=driver",
        "app.password=secret123"
})
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
class TripApiTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    String token;

    @BeforeEach
    void login() throws Exception {
        String body = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"driver\",\"password\":\"secret123\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode node = json.readTree(body);
        token = "Bearer " + node.get("token").asText();
    }

    @Test
    void wrongPasswordIsRejected() throws Exception {
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"driver\",\"password\":\"nope\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void tripsNeedLogin() throws Exception {
        mvc.perform(get("/api/trips?from=2026-12-01&to=2026-12-31"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void createListUpdateDeleteTrip() throws Exception {
        String created = mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-17\",\"slot\":\"MORNING\",\"riders\":[\"Arun\",\" priya \",\"arun\"]}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.riders", contains("Arun", "priya")))
                .andReturn().getResponse().getContentAsString();
        long id = json.readTree(created).get("id").asLong();

        // same date + slot again -> conflict
        mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-17\",\"slot\":\"MORNING\",\"riders\":[\"Rahul\"]}"))
                .andExpect(status().isConflict());

        mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-17\",\"slot\":\"EVENING\",\"riders\":[\"ARUN\",\"Rahul\"]}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.riders", contains("Arun", "Rahul")));

        mvc.perform(get("/api/trips?from=2026-12-01&to=2026-12-31").header("Authorization", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].slot").value("MORNING"));

        mvc.perform(get("/api/riders").header("Authorization", token))
                .andExpect(jsonPath("$[*].name", contains("Arun", "priya", "Rahul")));

        mvc.perform(put("/api/trips/" + id).header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-17\",\"slot\":\"MORNING\",\"riders\":[\"Priya\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.riders", contains("priya")));

        mvc.perform(delete("/api/trips/" + id).header("Authorization", token))
                .andExpect(status().isNoContent());

        mvc.perform(get("/api/trips?from=2026-12-01&to=2026-12-31").header("Authorization", token))
                .andExpect(jsonPath("$", hasSize(1)));
    }

    @Test
    void emptyRidersRejected() throws Exception {
        mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-17\",\"slot\":\"MORNING\",\"riders\":[]}"))
                .andExpect(status().isBadRequest());
    }
}
