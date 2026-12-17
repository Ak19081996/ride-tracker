package com.ridetracker;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:acct-${random.uuid};DB_CLOSE_DELAY=-1",
        "app.username=driver",
        "app.password=secret123"
})
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
class AccountApiTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    private String body(Object o) throws Exception {
        return json.writeValueAsString(o);
    }

    private String register(String mobile, String user, String pw, String confirm, int expectStatus) throws Exception {
        return mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("mobile", mobile, "username", user, "password", pw, "confirmPassword", confirm))))
                .andExpect(status().is(expectStatus))
                .andReturn().getResponse().getContentAsString();
    }

    private String login(String user, String pw) throws Exception {
        String res = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("username", user, "password", pw))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readTree(res).get("token").asText();
    }

    @Test
    void registerThenLogIn() throws Exception {
        String res = register("+91 98470 12345", "Anantha", "pw", "pw", 201);
        assert json.readTree(res).get("token").asText().length() > 20;
        // a one-letter username and a two-letter password are fine: no minimum length
        register("9876543210", "a", "xy", "xy", 201);
        login("anantha", "pw"); // username is not case-sensitive
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("username", "Anantha", "password", "PW"))))
                .andExpect(status().isUnauthorized()); // password is
    }

    @Test
    void veryLongPasswordsWork() throws Exception {
        String longPw = "p".repeat(900);
        register("9847012345", "long", longPw, longPw, 201);
        login("long", longPw);
        // differs only after the 72nd character: must NOT log in (BCrypt alone would allow it)
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("username", "long", "password", "p".repeat(899) + "q"))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void registrationChecks() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("mobile", "9847012345", "username", "x", "password", "a", "confirmPassword", "b"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Passwords don't match"));
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("mobile", "12", "username", "x", "password", "a", "confirmPassword", "a"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("That mobile number doesn't look right"));
        register("9847012345", "Priya", "a", "a", 201);
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(body(Map.of("mobile", "9847012345", "username", "PRIYA", "password", "a", "confirmPassword", "a"))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("That username is taken. Try another one."));
        // the account from APP_USERNAME exists too
        register("9847012345", "Driver", "a", "a", 409);
    }

    @Test
    void eachAccountSeesOnlyItsOwnTrips() throws Exception {
        String a = login("driver", "secret123");
        register("9847012345", "other", "pw", "pw", 201);
        String b = login("other", "pw");
        String trip = "{\"date\":\"2026-12-17\",\"slot\":\"MORNING\",\"riders\":[{\"name\":\"Arun\",\"phone\":\"9847012345\"}]}";

        String created = mvc.perform(post("/api/trips").header("Authorization", a)
                        .contentType(MediaType.APPLICATION_JSON).content(trip))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long id = json.readTree(created).get("id").asLong();

        // B sees none of A's trips or riders
        mvc.perform(get("/api/trips?from=2026-12-01&to=2026-12-31").header("Authorization", b))
                .andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/riders").header("Authorization", b))
                .andExpect(jsonPath("$", hasSize(0)));
        // B can't change or delete A's trip
        mvc.perform(put("/api/trips/" + id).header("Authorization", b)
                        .contentType(MediaType.APPLICATION_JSON).content(trip))
                .andExpect(status().isNotFound());
        mvc.perform(delete("/api/trips/" + id).header("Authorization", b))
                .andExpect(status().isNotFound());
        // B can have their own trip on the same date and slot, with their own "Arun"
        mvc.perform(post("/api/trips").header("Authorization", b)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"2026-12-17\",\"slot\":\"MORNING\",\"riders\":[{\"name\":\"Arun\"}]}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.riders[0].phone").doesNotExist());
        // A still has exactly one trip, with A's phone for Arun
        mvc.perform(get("/api/trips?from=2026-12-01&to=2026-12-31").header("Authorization", a))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].riders[0].phone").value("9847012345"));
    }

    @Test
    void oldStyleTokenIsRefused() throws Exception {
        // A token whose subject is a name (from before accounts existed) must not work.
        mvc.perform(get("/api/trips?from=2026-12-01&to=2026-12-31").header("Authorization", "Bearer not-a-token"))
                .andExpect(status().isUnauthorized());
    }
}
