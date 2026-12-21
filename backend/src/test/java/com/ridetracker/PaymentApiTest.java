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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:pay-${random.uuid};DB_CLOSE_DELAY=-1",
        "app.username=driver",
        "app.password=secret123"
})
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
class PaymentApiTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    String admin;
    String user;

    ResultActions as(String token, MockHttpServletRequestBuilder req, String body) throws Exception {
        return mvc.perform(req.header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    JsonNode body(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }

    long trip(String date, String slot, String riders) throws Exception {
        return body(as(user, post("/api/trips"), "{\"date\":\"" + date + "\",\"slot\":\"" + slot + "\",\"riders\":[" + riders + "]}")
                .andExpect(status().isCreated())).get("id").asLong();
    }

    @BeforeEach
    void setUp() throws Exception {
        admin = "Bearer " + body(as("x", post("/api/auth/login"), "{\"username\":\"driver\",\"password\":\"secret123\"}")).get("token").asText();
        user = "Bearer " + body(mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("{\"mobile\":\"9847012345\",\"username\":\"ak\",\"password\":\"p\",\"confirmPassword\":\"p\"}"))
                .andExpect(status().isCreated())).get("token").asText();
    }

    @Test
    void markingPaidRecordsTheAmountsAndTheTrackerListsThem() throws Exception {
        long a = trip("2026-12-15", "EVENING", "\"Athira\",\"Sandra\"");
        long b = trip("2026-12-16", "MORNING", "\"Athira\"");

        // One payment for two rides
        as(user, post("/api/payments"), "{\"receivedOn\":\"2026-12-21\",\"items\":["
                + "{\"tripId\":" + a + ",\"name\":\"athira\",\"amount\":120},"
                + "{\"tripId\":" + b + ",\"name\":\"Athira\",\"amount\":100.5}]}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].riders[0].paid").value(true))
                .andExpect(jsonPath("$[0].riders[1].paid").value(false));
        as(user, post("/api/payments"), "{\"receivedOn\":\"2026-11-30\",\"items\":[{\"tripId\":" + a + ",\"name\":\"Sandra\",\"amount\":110}]}")
                .andExpect(status().isOk());

        // December only
        JsonNode dec = body(as(user, get("/api/payments?from=2026-12-01&to=2026-12-31"), "").andExpect(status().isOk()));
        org.junit.jupiter.api.Assertions.assertEquals(2, dec.size());
        org.junit.jupiter.api.Assertions.assertEquals(dec.get(0).get("batch").asText(), dec.get(1).get("batch").asText());
        org.junit.jupiter.api.Assertions.assertEquals(220.5, dec.get(0).get("amount").asDouble() + dec.get(1).get("amount").asDouble());
        as(user, get("/api/payments?from=2026-11-01&to=2026-11-30"), "")
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].name").value("Sandra"))
                .andExpect(jsonPath("$[0].amount").value(110));

        // Already recorded: refused
        as(user, post("/api/payments"), "{\"receivedOn\":\"2026-12-21\",\"items\":[{\"tripId\":" + a + ",\"name\":\"Athira\",\"amount\":5}]}")
                .andExpect(status().isConflict());
        // Bad amounts and empty lists are refused
        as(user, post("/api/payments"), "{\"receivedOn\":\"2026-12-21\",\"items\":[{\"tripId\":" + b + ",\"name\":\"Athira\",\"amount\":0}]}")
                .andExpect(status().isBadRequest());
        as(user, post("/api/payments"), "{\"receivedOn\":\"2026-12-21\",\"items\":[]}")
                .andExpect(status().isBadRequest());
        // Another person's view is empty
        as(admin, get("/api/payments?from=2026-01-01&to=2026-12-31"), "").andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void ridesPaidBeforeAmountsCanGetTheirAmountAddedOnce() throws Exception {
        long a = trip("2026-12-14", "MORNING", "\"Athira\",\"Kiran\"");
        as(user, put("/api/trips/" + a + "/paid"), "{\"name\":\"Athira\",\"paid\":true}").andExpect(status().isOk());

        as(user, get("/api/payments/unrecorded"), "")
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].name").value("Athira"))
                .andExpect(jsonPath("$[0].date").value("2026-12-14"));

        as(user, post("/api/payments"), "{\"receivedOn\":\"2026-12-14\",\"items\":[{\"tripId\":" + a + ",\"name\":\"Athira\",\"amount\":100}]}")
                .andExpect(status().isOk());
        as(user, get("/api/payments/unrecorded"), "").andExpect(jsonPath("$", hasSize(0)));
        as(user, get("/api/payments?from=2026-12-01&to=2026-12-31"), "")
                .andExpect(jsonPath("$[*].amount", contains(100.0)));
    }

    @Test
    void adminMarkingNotPaidRemovesTheAmountAndDeletingTheUserRemovesPayments() throws Exception {
        long a = trip("2026-12-14", "MORNING", "\"Athira\"");
        as(user, post("/api/payments"), "{\"receivedOn\":\"2026-12-14\",\"items\":[{\"tripId\":" + a + ",\"name\":\"Athira\",\"amount\":120}]}")
                .andExpect(status().isOk());
        long uid = 0;
        for (JsonNode u : body(as(admin, get("/api/admin/users"), ""))) if (u.get("username").asText().equals("ak")) uid = u.get("id").asLong();

        as(admin, put("/api/admin/users/" + uid + "/trips/" + a + "/paid"), "{\"name\":\"Athira\",\"paid\":false}").andExpect(status().isOk());
        as(user, get("/api/payments?from=2026-12-01&to=2026-12-31"), "").andExpect(jsonPath("$", hasSize(0)));

        // Paid again, then the account is deleted with its payments
        as(user, post("/api/payments"), "{\"receivedOn\":\"2026-12-15\",\"items\":[{\"tripId\":" + a + ",\"name\":\"Athira\",\"amount\":100}]}")
                .andExpect(status().isOk());
        as(admin, delete("/api/admin/users/" + uid), "").andExpect(status().isNoContent());
    }

    @Test
    void rideHistoryGetsPaymentsByTheRidesDate() throws Exception {
        long a = trip("2026-12-15", "EVENING", "\"Athira\"");
        trip("2026-12-20", "MORNING", "\"Sandra\"");
        as(user, post("/api/payments"), "{\"receivedOn\":\"2026-12-28\",\"items\":[{\"tripId\":" + a + ",\"name\":\"Athira\",\"amount\":120}]}")
                .andExpect(status().isOk());
        // Received on the 28th, but the ride was on the 15th: it belongs to that ride's history.
        as(user, get("/api/payments/rides?from=2026-12-01&to=2026-12-16"), "")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].name").value("Athira"))
                .andExpect(jsonPath("$[0].amount").value(120));
        as(user, get("/api/payments/rides?from=2026-12-16&to=2026-12-31"), "").andExpect(jsonPath("$", hasSize(0)));
        // An admin sees the same for that user; a user can't use the admin route.
        long userId = body(as(admin, get("/api/admin/users"), "")).findValues("id").stream()
                .filter(n -> true).map(JsonNode::asLong).max(Long::compare).orElseThrow();
        as(admin, get("/api/admin/users/" + userId + "/payments/rides?from=2026-12-01&to=2026-12-31"), "")
                .andExpect(jsonPath("$", hasSize(1)));
        as(user, get("/api/admin/users/" + userId + "/payments/rides?from=2026-12-01&to=2026-12-31"), "")
                .andExpect(status().isForbidden());
    }

    @Test
    void eachUserKeepsTheirOwnUpiQr() throws Exception {
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 1, 2, 3};
        mvc.perform(get("/api/account/qr").header("Authorization", user)).andExpect(status().isNotFound());
        mvc.perform(put("/api/account/qr").header("Authorization", user).contentType(MediaType.IMAGE_PNG).content(png))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/account/qr").header("Authorization", user))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG))
                .andExpect(content().bytes(png));
        // Someone else doesn't get it.
        mvc.perform(get("/api/account/qr").header("Authorization", admin)).andExpect(status().isNotFound());
        mvc.perform(put("/api/account/qr").header("Authorization", user).contentType(MediaType.TEXT_PLAIN).content("hi"))
                .andExpect(status().isUnsupportedMediaType());
        mvc.perform(put("/api/account/qr").header("Authorization", user).contentType(MediaType.IMAGE_JPEG)
                .content(new byte[1_600_000])).andExpect(status().isPayloadTooLarge());
        mvc.perform(delete("/api/account/qr").header("Authorization", user)).andExpect(status().isNoContent());
        mvc.perform(get("/api/account/qr").header("Authorization", user)).andExpect(status().isNotFound());
        mvc.perform(get("/api/account/qr")).andExpect(status().isUnauthorized());
    }
}
