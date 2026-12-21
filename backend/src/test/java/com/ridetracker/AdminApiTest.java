package com.ridetracker;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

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
class AdminApiTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    JsonNode body(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }

    String login(String user, String pass) throws Exception {
        return "Bearer " + body(mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + user + "\",\"password\":\"" + pass + "\"}"))
                .andExpect(status().isOk())).get("token").asText();
    }

    String register(String user, String pass) throws Exception {
        return "Bearer " + body(mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("{\"mobile\":\"9847012345\",\"username\":\"" + user + "\",\"password\":\"" + pass
                        + "\",\"confirmPassword\":\"" + pass + "\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.role").value("USER"))).get("token").asText();
    }

    ResultActions as(String token, MockHttpServletRequestBuilder req, String content) throws Exception {
        return mvc.perform(req.header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(content));
    }

    long idOf(String admin, String username) throws Exception {
        for (JsonNode u : body(as(admin, get("/api/admin/users"), ""))) {
            if (u.get("username").asText().equals(username)) return u.get("id").asLong();
        }
        throw new AssertionError(username + " not listed");
    }

    @Test
    void readyMadeAdminCanSeeAndManageEveryone() throws Exception {
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"driver\",\"password\":\"secret123\"}"))
                .andExpect(jsonPath("$.role").value("ADMIN"));
        String admin = login("driver", "secret123");
        as(admin, get("/api/auth/me"), "").andExpect(jsonPath("$.role").value("ADMIN"));

        String arun = register("Arun", "old");
        as(arun, post("/api/trips"), "{\"date\":\"2026-12-17\",\"slot\":\"MORNING\",\"riders\":[\"Priya\"]}")
                .andExpect(status().isCreated());

        // Admin list: admins first, with counts; no password field anywhere
        as(admin, get("/api/admin/users"), "")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].username", contains("driver", "Arun")))
                .andExpect(jsonPath("$[1].trips").value(1))
                .andExpect(jsonPath("$[1].people").value(1))
                .andExpect(jsonPath("$[1].password").doesNotExist())
                .andExpect(jsonPath("$[1].passwordHash").doesNotExist());
        long arunId = idOf(admin, "Arun");

        // Reset Arun's password
        as(admin, put("/api/admin/users/" + arunId + "/password"), "{\"password\":\"new\",\"confirmPassword\":\"nope\"}")
                .andExpect(status().isBadRequest());
        as(admin, put("/api/admin/users/" + arunId + "/password"), "{\"password\":\"new\",\"confirmPassword\":\"new\"}")
                .andExpect(status().isOk());
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"arun\",\"password\":\"old\"}")).andExpect(status().isUnauthorized());
        login("arun", "new");

        // Admin adds a user
        as(admin, post("/api/admin/users"), "{\"username\":\"Priya\",\"password\":\"p\",\"role\":\"USER\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.role").value("USER"));
        as(admin, post("/api/admin/users"), "{\"username\":\"priya\",\"password\":\"p\"}")
                .andExpect(status().isConflict());
        login("Priya", "p");
    }

    @Test
    void ordinaryUsersCannotUseTheAdminApi() throws Exception {
        String arun = register("Arun", "x");
        as(arun, get("/api/admin/users"), "").andExpect(status().isForbidden());
        as(arun, put("/api/admin/users/1/password"), "{\"password\":\"h\",\"confirmPassword\":\"h\"}")
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/users")).andExpect(status().isUnauthorized());
    }

    @Test
    void rolesChangeAtOnceAndAdminsCannotLockThemselvesOut() throws Exception {
        String admin = login("driver", "secret123");
        String arun = register("Arun", "x");
        long arunId = idOf(admin, "Arun");
        long adminId = idOf(admin, "driver");

        as(admin, put("/api/admin/users/" + arunId + "/role"), "{\"role\":\"ADMIN\"}")
                .andExpect(jsonPath("$.role").value("ADMIN"));
        // Arun's existing token now has admin rights
        as(arun, get("/api/admin/users"), "").andExpect(status().isOk());
        as(arun, put("/api/admin/users/" + arunId + "/role"), "{\"role\":\"USER\"}").andExpect(status().isConflict());
        as(admin, put("/api/admin/users/" + arunId + "/role"), "{\"role\":\"USER\"}").andExpect(status().isOk());
        as(arun, get("/api/admin/users"), "").andExpect(status().isForbidden());

        as(admin, put("/api/admin/users/" + adminId + "/role"), "{\"role\":\"USER\"}").andExpect(status().isConflict());
        as(admin, delete("/api/admin/users/" + adminId), "").andExpect(status().isConflict());
    }

    @Test
    void deletingAnAccountRemovesItsDataAndLogsItOut() throws Exception {
        String admin = login("driver", "secret123");
        String arun = register("Arun", "x");
        String trip = body(as(arun, post("/api/trips"),
                "{\"date\":\"2026-12-17\",\"slot\":\"MORNING\",\"riders\":[\"Priya\"]}")).get("id").asText();
        as(arun, put("/api/trips/" + trip + "/paid"), "{\"name\":\"Priya\",\"paid\":true}").andExpect(status().isOk());

        as(admin, delete("/api/admin/users/" + idOf(admin, "Arun")), "").andExpect(status().isNoContent());
        as(admin, get("/api/admin/users"), "").andExpect(jsonPath("$", hasSize(1)));
        as(arun, get("/api/trips?from=2026-12-01&to=2026-12-31"), "").andExpect(status().isUnauthorized());
        // The name is free again
        register("Arun", "y");
    }

    @Test
    void adminCanSeeAUsersRidesAndOnlyMarkThemNotPaid() throws Exception {
        String admin = login("driver", "secret123");
        String arun = register("arun", "pw");
        long arunId = idOf(admin, "arun");
        long trip = body(as(arun, post("/api/trips"),
                "{\"date\":\"2026-12-14\",\"slot\":\"MORNING\",\"riders\":[\"Priya\",\"Rahul\"]}")
                .andExpect(status().isCreated())).get("id").asLong();
        as(arun, put("/api/trips/" + trip + "/paid"), "{\"name\":\"Priya\",\"paid\":true}").andExpect(status().isOk());
        // The user can't undo it
        as(arun, put("/api/trips/" + trip + "/paid"), "{\"name\":\"Priya\",\"paid\":false}").andExpect(status().isForbidden());

        // The admin sees Arun's rides
        as(admin, get("/api/admin/users/" + arunId + "/trips?from=2026-12-01&to=2026-12-31"), "")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].riders[0].name").value("Priya"))
                .andExpect(jsonPath("$[0].riders[0].paid").value(true));
        // ...can only set back to not paid
        as(admin, put("/api/admin/users/" + arunId + "/trips/" + trip + "/paid"), "{\"name\":\"Rahul\",\"paid\":true}")
                .andExpect(status().isBadRequest());
        as(admin, put("/api/admin/users/" + arunId + "/trips/" + trip + "/paid"), "{\"name\":\"Priya\",\"paid\":false}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.riders[0].paid").value(false));
        // A trip id from another user is not found
        as(admin, put("/api/admin/users/" + idOf(admin, "driver") + "/trips/" + trip + "/paid"), "{\"name\":\"Priya\",\"paid\":false}")
                .andExpect(status().isNotFound());
        // Ordinary users can't use it
        as(arun, get("/api/admin/users/" + arunId + "/trips?from=2026-12-01&to=2026-12-31"), "")
                .andExpect(status().isForbidden());
    }

    @Test
    void usersCantTouchPastRidesButAdminsCanChangeAnything() throws Exception {
        // The test clock is 1 Nov 2026, 6 AM in India.
        String admin = login("driver", "secret123");
        String arun = register("arun", "pw");
        long arunId = idOf(admin, "arun");
        String past = "{\"date\":\"2026-10-31\",\"slot\":\"EVENING\",\"riders\":[\"Priya\",\"Rahul\"]}";
        as(arun, post("/api/trips"), past)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("Past rides")));

        // The admin adds it for Arun, and marks Priya paid with an amount
        long trip = body(as(admin, post("/api/admin/users/" + arunId + "/trips"), past)
                .andExpect(status().isCreated())).get("id").asLong();
        as(admin, post("/api/admin/users/" + arunId + "/payments"),
                "{\"receivedOn\":\"2026-10-31\",\"items\":[{\"tripId\":" + trip + ",\"name\":\"Priya\",\"amount\":100}]}")
                .andExpect(status().isOk());
        as(admin, get("/api/admin/users/" + arunId + "/riders"), "")
                .andExpect(jsonPath("$[*].name", contains("Priya", "Rahul")));

        // Arun can still see it but not edit, move or delete it
        String edit = "{\"date\":\"2026-10-31\",\"slot\":\"EVENING\",\"riders\":[\"Priya\"]}";
        as(arun, put("/api/trips/" + trip), edit).andExpect(status().isForbidden());
        as(arun, put("/api/trips/" + trip + "/move"), "{\"date\":\"2026-11-02\"}").andExpect(status().isForbidden());
        as(arun, delete("/api/trips/" + trip), "").andExpect(status().isForbidden());

        // The admin can take Priya off even though she paid: her payment goes too
        as(admin, put("/api/admin/users/" + arunId + "/trips/" + trip),
                "{\"date\":\"2026-10-31\",\"slot\":\"EVENING\",\"riders\":[\"Rahul\"]}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.riders", hasSize(1)));
        as(arun, get("/api/payments?from=2026-10-01&to=2026-10-31"), "").andExpect(jsonPath("$", hasSize(0)));
        as(admin, put("/api/admin/users/" + arunId + "/trips/" + trip + "/move"), "{\"date\":\"2026-10-30\"}")
                .andExpect(status().isOk());
        as(admin, delete("/api/admin/users/" + arunId + "/trips/" + trip), "").andExpect(status().isNoContent());
    }
}
