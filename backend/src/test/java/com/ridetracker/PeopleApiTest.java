package com.ridetracker;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:test-${random.uuid};DB_CLOSE_DELAY=-1",
        "app.username=driver",
        "app.password=secret123"
})
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
class PeopleApiTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    String token;

    @BeforeEach
    void login() throws Exception {
        String body = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"driver\",\"password\":\"secret123\"}"))
                .andReturn().getResponse().getContentAsString();
        token = "Bearer " + json.readTree(body).get("token").asText();
    }

    ResultActions send(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder req, String body)
            throws Exception {
        return mvc.perform(req.header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    long id(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString()).get("id").asLong();
    }

    @Test
    void addEditAndRemovePeople() throws Exception {
        long arun = id(send(post("/api/riders"), "{\"name\":\" Arun \",\"phone\":\"98470 12345\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Arun"))
                .andExpect(jsonPath("$.phone").value("9847012345")));
        send(post("/api/riders"), "{\"name\":\"Vishnu\"}").andExpect(status().isCreated());

        // duplicate name (any case), blank name, bad phone
        send(post("/api/riders"), "{\"name\":\"ARUN\"}").andExpect(status().isConflict());
        send(post("/api/riders"), "{\"name\":\"  \"}").andExpect(status().isBadRequest());
        send(post("/api/riders"), "{\"name\":\"Bad\",\"phone\":\"12ab\"}").andExpect(status().isBadRequest());

        mvc.perform(get("/api/riders").header("Authorization", token))
                .andExpect(jsonPath("$[*].name", contains("Arun", "Vishnu")));

        // Arun rides; renaming him shows on the trip; clearing the phone works
        send(post("/api/trips"), "{\"date\":\"2026-12-17\",\"slot\":\"MORNING\",\"riders\":[\"arun\"]}")
                .andExpect(jsonPath("$.riders[0].name").value("Arun"));
        send(put("/api/riders/" + arun), "{\"name\":\"Arun K\",\"phone\":\"\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.phone").doesNotExist());
        mvc.perform(get("/api/trips?from=2026-12-17&to=2026-12-17").header("Authorization", token))
                .andExpect(jsonPath("$[0].riders[0].name").value("Arun K"));
        send(put("/api/riders/" + arun), "{\"name\":\"vishnu\"}").andExpect(status().isConflict());

        // Removing Arun hides him from People but the trip keeps him
        mvc.perform(delete("/api/riders/" + arun).header("Authorization", token)).andExpect(status().isNoContent());
        mvc.perform(get("/api/riders").header("Authorization", token))
                .andExpect(jsonPath("$[*].name", contains("Vishnu")));
        mvc.perform(get("/api/trips?from=2026-12-17&to=2026-12-17").header("Authorization", token))
                .andExpect(jsonPath("$[0].riders[0].name").value("Arun K"));
        // Adding him again brings the same person back
        send(post("/api/riders"), "{\"name\":\"Arun K\"}").andExpect(status().isCreated());
        mvc.perform(get("/api/riders").header("Authorization", token)).andExpect(jsonPath("$", hasSize(2)));
    }

    @Test
    void tripRidersCanSkipThePeopleList() throws Exception {
        send(post("/api/trips"), "{\"date\":\"2026-12-17\",\"slot\":\"MORNING\",\"riders\":["
                + "{\"name\":\"Guest\",\"save\":false},{\"name\":\"Priya\",\"save\":true},{\"name\":\"Old client\"}]}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.riders", hasSize(3)));
        mvc.perform(get("/api/riders").header("Authorization", token))
                .andExpect(jsonPath("$[*].name", contains("Old client", "Priya")));
        // Later saving the guest from a trip adds them to People
        send(post("/api/trips"), "{\"date\":\"2026-12-18\",\"slot\":\"MORNING\",\"riders\":[{\"name\":\"guest\",\"save\":true}]}")
                .andExpect(status().isCreated());
        mvc.perform(get("/api/riders").header("Authorization", token))
                .andExpect(jsonPath("$[*].name", contains("Guest", "Old client", "Priya")));
    }

    @Test
    void otherAccountsCannotTouchMyPeople() throws Exception {
        long arun = id(send(post("/api/riders"), "{\"name\":\"Arun\"}"));
        String other = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mobile\":\"9847000000\",\"username\":\"b\",\"password\":\"x\",\"confirmPassword\":\"x\"}"))
                .andReturn().getResponse().getContentAsString();
        String otherToken = "Bearer " + json.readTree(other).get("token").asText();
        mvc.perform(delete("/api/riders/" + arun).header("Authorization", otherToken)).andExpect(status().isNotFound());
        mvc.perform(get("/api/riders").header("Authorization", otherToken)).andExpect(jsonPath("$", hasSize(0)));
    }
}
