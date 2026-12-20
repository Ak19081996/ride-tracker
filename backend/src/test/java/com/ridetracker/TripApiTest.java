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
        "spring.datasource.url=jdbc:h2:mem:test-${random.uuid};DB_CLOSE_DELAY=-1",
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
                .andExpect(jsonPath("$.riders[*].name", contains("Arun", "priya")))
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
                .andExpect(jsonPath("$.riders[*].name", contains("Arun", "Rahul")));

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
                .andExpect(jsonPath("$.riders[*].name", contains("priya")));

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

    @Test
    void quickRideRidersNeedNoNames() throws Exception {
        // Only Quick Ride riders: no names or phones needed
        String created = mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-18\",\"slot\":\"MORNING\",\"quickRide\":2}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.quickRide").value(2))
                .andExpect(jsonPath("$.riders", hasSize(0)))
                .andReturn().getResponse().getContentAsString();
        long id = json.readTree(created).get("id").asLong();

        // Mixed: one Quick Ride rider plus a WhatsApp rider
        mvc.perform(put("/api/trips/" + id).header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-18\",\"slot\":\"MORNING\",\"quickRide\":1,\"riders\":[{\"name\":\"Arun\",\"phone\":\"9847012345\"}]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.quickRide").value(1))
                .andExpect(jsonPath("$.riders[0].name").value("Arun"));

        // Older clients that don't send quickRide get 0
        mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-18\",\"slot\":\"EVENING\",\"riders\":[\"Priya\"]}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.quickRide").value(0));

        // Nobody at all, or a silly count, is rejected
        mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-19\",\"slot\":\"MORNING\",\"quickRide\":0,\"riders\":[]}"))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-19\",\"slot\":\"MORNING\",\"quickRide\":-1,\"riders\":[\"Arun\"]}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void whatsAppRidersCanBeMarkedPaid() throws Exception {
        String created = mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-20\",\"slot\":\"MORNING\",\"quickRide\":1,\"riders\":[\"Arun\",\"Priya\"]}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.riders[0].paid").value(false))
                .andReturn().getResponse().getContentAsString();
        long id = json.readTree(created).get("id").asLong();

        // Mark Arun paid (name matching ignores case)
        mvc.perform(put("/api/trips/" + id + "/paid").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"arun\",\"paid\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.riders[0].paid").value(true))
                .andExpect(jsonPath("$.riders[1].paid").value(false));

        mvc.perform(get("/api/trips?from=2026-12-20&to=2026-12-20").header("Authorization", token))
                .andExpect(jsonPath("$[0].riders[0].paid").value(true));

        // Editing the trip keeps Arun paid; removing Priya and re-adding her starts unpaid
        mvc.perform(put("/api/trips/" + id).header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-20\",\"slot\":\"MORNING\",\"riders\":[\"Arun\",\"Rahul\"]}"))
                .andExpect(jsonPath("$.riders[0].paid").value(true))
                .andExpect(jsonPath("$.riders[1].paid").value(false));

        // Paid is final: it can't be set back to not paid here (only an admin can)
        mvc.perform(put("/api/trips/" + id + "/paid").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Arun\",\"paid\":false}"))
                .andExpect(status().isForbidden());

        // ...and a paid rider can't be removed from the trip
        mvc.perform(put("/api/trips/" + id).header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-20\",\"slot\":\"MORNING\",\"riders\":[\"Rahul\"]}"))
                .andExpect(status().isConflict());
        mvc.perform(get("/api/trips?from=2026-12-20&to=2026-12-20").header("Authorization", token))
                .andExpect(jsonPath("$[0].riders[*].name", contains("Arun", "Rahul")))
                .andExpect(jsonPath("$[0].riders[0].paid").value(true));

        // Someone not on the trip
        mvc.perform(put("/api/trips/" + id + "/paid").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Priya\",\"paid\":true}"))
                .andExpect(status().isNotFound());

        // A trip someone has paid for can't be deleted
        mvc.perform(delete("/api/trips/" + id).header("Authorization", token))
                .andExpect(status().isConflict());
    }

    @Test
    void phoneNumbersAreSavedPerPerson() throws Exception {
        // new style: objects with an optional phone
        mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-17\",\"slot\":\"MORNING\",\"riders\":[{\"name\":\"Arun\",\"phone\":\"+91 98470-12345\"},{\"name\":\"Priya\"}]}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.riders[0].phone").value("+919847012345"))
                .andExpect(jsonPath("$.riders[1].phone").doesNotExist());

        // a later trip without a phone keeps the saved number
        mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-17\",\"slot\":\"EVENING\",\"riders\":[{\"name\":\"arun\"}]}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.riders[0].phone").value("+919847012345"));

        mvc.perform(get("/api/riders").header("Authorization", token))
                .andExpect(jsonPath("$[0].name").value("Arun"))
                .andExpect(jsonPath("$[0].phone").value("+919847012345"));

        // bad number is rejected
        mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-18\",\"slot\":\"MORNING\",\"riders\":[{\"name\":\"Rahul\",\"phone\":\"abc\"}]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Phone number for Rahul doesn't look right"));
    }

    @Test
    void tripCanBeMovedToAnotherDayKeepingPayments() throws Exception {
        String morning = mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-16\",\"slot\":\"MORNING\",\"riders\":[\"Arun\",\"Priya\"],\"quickRide\":1}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long id = json.readTree(morning).get("id").asLong();
        mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-16\",\"slot\":\"EVENING\",\"riders\":[\"Arun\"]}"))
                .andExpect(status().isCreated());
        mvc.perform(post("/api/trips").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-18\",\"slot\":\"MORNING\",\"riders\":[\"Rahul\"]}"))
                .andExpect(status().isCreated());
        mvc.perform(put("/api/trips/" + id + "/paid").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Priya\",\"paid\":true}"))
                .andExpect(status().isOk());

        // Only the morning trip moves; riders, Quick Ride and payments stay
        mvc.perform(put("/api/trips/" + id + "/move").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"date\":\"2026-12-17\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.date").value("2026-12-17"))
                .andExpect(jsonPath("$.slot").value("MORNING"))
                .andExpect(jsonPath("$.quickRide").value(1))
                .andExpect(jsonPath("$.riders[*].name", contains("Arun", "Priya")))
                .andExpect(jsonPath("$.riders[1].paid").value(true));
        mvc.perform(get("/api/trips?from=2026-12-16&to=2026-12-16").header("Authorization", token))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].slot").value("EVENING"));

        // A day that already has a morning ride is refused
        mvc.perform(put("/api/trips/" + id + "/move").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"date\":\"2026-12-18\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("Fri 18 Dec already has a morning ride"));
    }
}
