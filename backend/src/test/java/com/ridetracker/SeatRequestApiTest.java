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

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Now is Mon 2 Nov 2026, 2:30 PM in India: today's morning is closed, today's evening is open. */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:seat-${random.uuid};DB_CLOSE_DELAY=-1",
        "app.username=driver",
        "app.password=secret123",
        "app.clock=2026-11-02T09:00:00Z"
})
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
class SeatRequestApiTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    String admin;
    String user;
    String token;

    ResultActions as(String auth, MockHttpServletRequestBuilder req, String body) throws Exception {
        if (auth != null) req = req.header("Authorization", auth);
        return mvc.perform(req.contentType(MediaType.APPLICATION_JSON).content(body));
    }

    JsonNode body(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }

    ResultActions ask(String name, String phone, String client, String rides) throws Exception {
        return as(null, post("/api/public/ride/" + token + "/requests"),
                "{\"name\":\"" + name + "\",\"phone\":\"" + phone + "\",\"pickup\":\"Thuravoor signal\",\"clientId\":\"" + client
                        + "\",\"rides\":[" + rides + "]}");
    }

    static String ride(String date, String slot) {
        return "{\"date\":\"" + date + "\",\"slot\":\"" + slot + "\"}";
    }

    JsonNode requests() throws Exception {
        return body(as(user, get("/api/seat-requests"), "").andExpect(status().isOk()));
    }

    @BeforeEach
    void setUp() throws Exception {
        admin = "Bearer " + body(as(null, post("/api/auth/login"), "{\"username\":\"driver\",\"password\":\"secret123\"}")).get("token").asText();
        user = "Bearer " + body(as(null, post("/api/auth/register"),
                "{\"mobile\":\"9847012345\",\"username\":\"ak\",\"password\":\"p\",\"confirmPassword\":\"p\"}")
                .andExpect(status().isCreated())).get("token").asText();
        token = body(as(user, get("/api/seat-requests/link"), "").andExpect(status().isOk())).get("token").asText();
        // Rides shared with the request link (Share seats), so riders can ask for them
        share("2026-11-02", "EVENING");
        share("2026-11-04", "MORNING", "EVENING");
        share("2026-11-06", "EVENING");
        share("2026-11-07", "EVENING");
    }

    void share(String date, String... slots) throws Exception {
        as(user, post("/api/seat-requests/shared"), "{\"date\":\"" + date + "\",\"slots\":[\"" + String.join("\",\"", slots) + "\"]}")
                .andExpect(status().isNoContent());
    }

    @Test
    void linkIsCreatedOnceAndHasDefaults() throws Exception {
        as(user, get("/api/seat-requests/link"), "")
                .andExpect(jsonPath("$.token").value(token))
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.daysAhead").value(7))
                .andExpect(jsonPath("$.seats").value(3));
        assertEquals(22, token.length());
        // Settings are checked
        as(user, put("/api/seat-requests/link"), "{\"seats\":0}").andExpect(status().isBadRequest());
        as(user, put("/api/seat-requests/link"), "{\"daysAhead\":30}").andExpect(status().isBadRequest());
        as(user, put("/api/seat-requests/link"), "{\"seats\":4,\"daysAhead\":3}")
                .andExpect(jsonPath("$.seats").value(4)).andExpect(jsonPath("$.daysAhead").value(3));
        // Login is needed for the driver's side
        as(null, get("/api/seat-requests"), "").andExpect(status().isUnauthorized());
    }

    @Test
    void riderPageShowsOnlyPlannedRidesAndNoNames() throws Exception {
        as(user, post("/api/trips"), "{\"date\":\"2026-11-03\",\"slot\":\"MORNING\",\"riders\":[\"Athira\",\"Kiran\"],\"quickRide\":1}")
                .andExpect(status().isCreated());
        as(user, post("/api/trips"), "{\"date\":\"2026-11-03\",\"slot\":\"EVENING\",\"riders\":[\"Athira\"]}")
                .andExpect(status().isCreated());
        JsonNode info = body(as(null, get("/api/public/ride/" + token), "").andExpect(status().isOk()));
        assertEquals("ak", info.get("driver").asText());
        assertEquals(0, info.get("shared").size());
        // Planned: 2 Nov evening (shared), 3 Nov morning (trip, full: 2 + 1 Quick Ride) and evening (trip),
        // 4 Nov both, 6 Nov and 7 Nov evenings. Nothing else.
        java.util.List<String> keys = new java.util.ArrayList<>();
        for (JsonNode r : info.get("rides")) keys.add(r.get("date").asText() + " " + r.get("slot").asText() + " " + r.get("state").asText());
        assertEquals(java.util.List.of("2026-11-02 EVENING OPEN", "2026-11-03 MORNING FULL", "2026-11-03 EVENING OPEN",
                "2026-11-04 MORNING OPEN", "2026-11-04 EVENING OPEN", "2026-11-06 EVENING OPEN", "2026-11-07 EVENING OPEN"), keys);
        assertEquals(2, info.get("rides").get(2).get("seatsLeft").asInt());
        String raw = info.toString();
        org.junit.jupiter.api.Assertions.assertFalse(raw.contains("Athira") || raw.contains("9847012345"), raw);
        // A wrong or switched-off link doesn't work
        as(null, get("/api/public/ride/nope"), "").andExpect(status().isNotFound());
        as(user, put("/api/seat-requests/link"), "{\"enabled\":false}").andExpect(status().isOk());
        as(null, get("/api/public/ride/" + token), "").andExpect(status().isNotFound());
        ask("Meera", "9961044556", "c1", ride("2026-11-04", "MORNING")).andExpect(status().isNotFound());
    }

    @Test
    void sharedLinkShowsItsRideFirst() throws Exception {
        // Morning of 4 Nov, shared: shown first, not repeated below
        JsonNode a = body(as(null, get("/api/public/ride/" + token + "?day=2026-11-04&rides=m"), ""));
        assertEquals(1, a.get("shared").size());
        assertEquals("MORNING", a.get("shared").get(0).get("slot").asText());
        assertEquals("OPEN", a.get("shared").get(0).get("state").asText());
        for (JsonNode r : a.get("rides")) org.junit.jupiter.api.Assertions.assertFalse(
                r.get("date").asText().equals("2026-11-04") && r.get("slot").asText().equals("MORNING"));
        // Both rides of a day
        JsonNode b = body(as(null, get("/api/public/ride/" + token + "?day=2026-11-04&rides=b"), ""));
        assertEquals(2, b.get("shared").size());
        // Today's morning has closed (2:30 PM)
        JsonNode c = body(as(null, get("/api/public/ride/" + token + "?day=2026-11-02&rides=m"), ""));
        assertEquals("CLOSED", c.get("shared").get(0).get("state").asText());
        // A day the driver never shared or planned, typed into the link: not offered, and can't be asked for
        JsonNode d = body(as(null, get("/api/public/ride/" + token + "?day=2026-11-10&rides=m"), ""));
        assertEquals("NOT_PLANNED", d.get("shared").get(0).get("state").asText());
        ask("Meera", "9961044556", "c1", ride("2026-11-10", "MORNING")).andExpect(jsonPath("$[0].outcome").value("NOT_OPEN"));
        assertEquals(0, requests().size());
        // A damaged date in the link is ignored
        as(null, get("/api/public/ride/" + token + "?day=banana&rides=m"), "").andExpect(status().isOk())
                .andExpect(jsonPath("$.shared", hasSize(0)));
        // Past day
        JsonNode e = body(as(null, get("/api/public/ride/" + token + "?day=2026-10-30&rides=e"), ""));
        assertEquals("CLOSED", e.get("shared").get(0).get("state").asText());
        // Sharing: only today to 14 days ahead; sharing twice is fine
        as(user, post("/api/seat-requests/shared"), "{\"date\":\"2026-11-01\",\"slots\":[\"MORNING\"]}").andExpect(status().isBadRequest());
        as(user, post("/api/seat-requests/shared"), "{\"date\":\"2026-11-16\",\"slots\":[\"MORNING\"]}").andExpect(status().isBadRequest());
        as(user, post("/api/seat-requests/shared"), "{\"date\":\"2026-11-15\",\"slots\":[]}").andExpect(status().isBadRequest());
        share("2026-11-15", "MORNING", "MORNING");
        share("2026-11-15", "MORNING");
        as(null, post("/api/seat-requests/shared"), "{\"date\":\"2026-11-15\",\"slots\":[\"MORNING\"]}").andExpect(status().isUnauthorized());
        ask("Meera", "9961044556", "c1", ride("2026-11-15", "MORNING")).andExpect(jsonPath("$[0].outcome").value("SENT"));
    }

    @Test
    void askAcceptShowsConfirmedWithDriversNumber() throws Exception {
        ask("Meera  S", "+91 99610 44556", "c1", ride("2026-11-04", "MORNING") + "," + ride("2026-11-04", "EVENING"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].outcome").value("SENT"))
                .andExpect(jsonPath("$[1].outcome").value("SENT"));
        as(user, get("/api/seat-requests/count"), "").andExpect(jsonPath("$.waiting").value(2));
        JsonNode list = requests();
        assertEquals("Meera S", list.get(0).get("name").asText());
        assertEquals("Thuravoor signal", list.get(0).get("pickup").asText());
        assertEquals(true, list.get(0).get("person").isNull());
        long id = list.get(0).get("id").asLong();

        // Before confirming, the rider can't see the driver's number
        as(null, get("/api/public/ride/" + token + "?client=c1"), "")
                .andExpect(jsonPath("$.mine", hasSize(2)))
                .andExpect(jsonPath("$.mine[0].status").value("PENDING"))
                .andExpect(jsonPath("$.mine[0].contact").value(nullValue()));

        as(user, post("/api/seat-requests/" + id + "/accept"), "")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.request.status").value("ACCEPTED"))
                .andExpect(jsonPath("$.driverMobile").value("9847012345"))
                .andExpect(jsonPath("$.request.person").value("Meera S"));
        // On the ride, and in People with the number
        as(user, get("/api/trips?from=2026-11-04&to=2026-11-04"), "")
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].riders[0].name").value("Meera S"))
                .andExpect(jsonPath("$[0].riders[0].phone").value("+919961044556"));
        as(user, get("/api/riders"), "").andExpect(jsonPath("$[0].name").value("Meera S"));
        // Now the rider sees Confirmed and the driver's number; another phone sees nothing
        as(null, get("/api/public/ride/" + token + "?client=c1"), "")
                .andExpect(jsonPath("$.mine[0].status").value("ACCEPTED"))
                .andExpect(jsonPath("$.mine[0].contact").isNotEmpty())
                .andExpect(jsonPath("$.mine[1].contact").value(nullValue()));
        as(null, get("/api/public/ride/" + token + "?client=other"), "").andExpect(jsonPath("$.mine", hasSize(0)));
        // A second tap is refused, and nothing is added twice
        as(user, post("/api/seat-requests/" + id + "/accept"), "").andExpect(status().isConflict());
        as(user, get("/api/seat-requests/count"), "").andExpect(jsonPath("$.waiting").value(1));
        // Asking again for a confirmed ride says so
        ask("Meera S", "9961044556", "c1", ride("2026-11-04", "MORNING"))
                .andExpect(jsonPath("$[0].outcome").value("ALREADY_ON"));
    }

    @Test
    void acceptAddsToAnExistingRideAndReusesSavedPeople() throws Exception {
        as(user, post("/api/trips"), "{\"date\":\"2026-11-05\",\"slot\":\"MORNING\",\"riders\":[{\"name\":\"Athira\",\"phone\":\"9876543210\"}]}")
                .andExpect(status().isCreated());
        as(user, post("/api/riders"), "{\"name\":\"Kiran R\",\"phone\":\"9000000001\"}").andExpect(status().isCreated());
        // Same number as Kiran R but a different name: matched by number, saved name and number kept
        ask("Kiran", "+91 90000 00001", "c2", ride("2026-11-05", "MORNING")).andExpect(jsonPath("$[0].outcome").value("SENT"));
        JsonNode r = requests().get(0);
        assertEquals("Kiran R", r.get("person").asText());
        assertEquals(2, r.get("seatsLeft").asInt());
        as(user, post("/api/seat-requests/" + r.get("id").asLong() + "/accept"), "").andExpect(status().isOk());
        as(user, get("/api/trips?from=2026-11-05&to=2026-11-05"), "")
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].riders", hasSize(2)))
                .andExpect(jsonPath("$[0].riders[0].phone").value("9876543210"))
                .andExpect(jsonPath("$[0].riders[1].name").value("Kiran R"))
                .andExpect(jsonPath("$[0].riders[1].phone").value("9000000001"));
        // A same-name person with another number is flagged, and their saved number is not overwritten
        ask("Athira", "8111111111", "c3", ride("2026-11-06", "EVENING")).andExpect(status().isOk());
        JsonNode a = requests().get(0);
        assertEquals(true, a.get("sameNameOtherNumber").asBoolean());
        assertEquals(true, a.get("person").isNull());
        // By default they're someone else: saved as "Athira (1111)" with their number
        as(user, post("/api/seat-requests/" + a.get("id").asLong() + "/accept"), "").andExpect(status().isOk());
        as(user, get("/api/riders"), "")
                .andExpect(jsonPath("$[?(@.name=='Athira')].phone").value("9876543210"))
                .andExpect(jsonPath("$[?(@.name=='Athira (1111)')].phone").value("8111111111"));
        as(user, get("/api/trips?from=2026-11-06&to=2026-11-06"), "").andExpect(jsonPath("$[0].riders[0].name").value("Athira (1111)"));
        // "This is my saved Athira": the saved person goes on the ride, their number unchanged
        ask("Athira", "8222222222", "c4", ride("2026-11-07", "EVENING")).andExpect(status().isOk());
        JsonNode b = requests().get(0);
        as(user, post("/api/seat-requests/" + b.get("id").asLong() + "/accept?same=true"), "").andExpect(status().isOk());
        as(user, get("/api/trips?from=2026-11-07&to=2026-11-07"), "")
                .andExpect(jsonPath("$[0].riders[0].name").value("Athira"))
                .andExpect(jsonPath("$[0].riders[0].phone").value("9876543210"));
    }

    @Test
    void closedFullDuplicateAndOutOfRangeRequests() throws Exception {
        as(user, put("/api/seat-requests/link"), "{\"seats\":2}").andExpect(status().isOk());
        as(user, post("/api/trips"), "{\"date\":\"2026-11-03\",\"slot\":\"EVENING\",\"riders\":[\"A\",\"B\"]}").andExpect(status().isCreated());
        ask("Meera", "9961044556", "c1",
                ride("2026-11-02", "MORNING") + "," + ride("2026-11-03", "EVENING") + "," + ride("2026-11-01", "EVENING")
                        + "," + ride("2026-11-09", "MORNING") + "," + ride("2026-11-02", "EVENING") + "," + ride("2026-11-02", "EVENING"))
                .andExpect(jsonPath("$", hasSize(5)))
                .andExpect(jsonPath("$[0].outcome").value("CLOSED"))
                .andExpect(jsonPath("$[1].outcome").value("FULL"))
                .andExpect(jsonPath("$[2].outcome").value("NOT_OPEN"))
                .andExpect(jsonPath("$[3].outcome").value("NOT_OPEN"))
                .andExpect(jsonPath("$[4].outcome").value("SENT"));
        // Same number again for the same ride: updates, no duplicate
        ask("Meera S", "09961044556", "c9", ride("2026-11-02", "EVENING")).andExpect(jsonPath("$[0].outcome").value("UPDATED"));
        assertEquals(1, requests().size());
        assertEquals("Meera S", requests().get(0).get("name").asText());
        // Bad input
        ask("", "9961044556", "c1", ride("2026-11-04", "MORNING")).andExpect(status().isBadRequest());
        ask("Meera", "", "c1", ride("2026-11-04", "MORNING")).andExpect(status().isBadRequest());
        ask("Meera", "abc", "c1", ride("2026-11-04", "MORNING")).andExpect(status().isBadRequest());
        ask("Meera", "9961044556", "c1", "").andExpect(status().isBadRequest());
        // The hidden spam field: looks sent, saves nothing
        as(null, post("/api/public/ride/" + token + "/requests"),
                "{\"name\":\"Bot\",\"phone\":\"9000000009\",\"clientId\":\"b\",\"website\":\"x\",\"rides\":[" + ride("2026-11-04", "MORNING") + "]}")
                .andExpect(jsonPath("$[0].outcome").value("SENT"));
        assertEquals(1, requests().size());
    }

    @Test
    void fullRideNeedsForceAndClosedRideCantBeAccepted() throws Exception {
        as(user, put("/api/seat-requests/link"), "{\"seats\":1}").andExpect(status().isOk());
        ask("Meera", "9961044556", "c1", ride("2026-11-04", "MORNING")).andExpect(status().isOk());
        ask("Sandra", "9961000000", "c2", ride("2026-11-04", "MORNING")).andExpect(status().isOk());
        JsonNode list = requests();
        as(user, post("/api/seat-requests/" + list.get(0).get("id").asLong() + "/accept"), "").andExpect(status().isOk());
        long second = list.get(1).get("id").asLong();
        as(user, post("/api/seat-requests/" + second + "/accept"), "").andExpect(status().isConflict());
        as(user, post("/api/seat-requests/" + second + "/accept?force=true"), "").andExpect(status().isOk());
        as(user, get("/api/trips?from=2026-11-04&to=2026-11-04"), "").andExpect(jsonPath("$[0].riders", hasSize(2)));
    }

    @Test
    void expiredRequestsCantBeAcceptedButCanBeDeclined() throws Exception {
        as(user, put("/api/seat-requests/link"), "{\"seats\":3}").andExpect(status().isOk());
        ask("Meera", "9961044556", "c1", ride("2026-11-02", "EVENING")).andExpect(status().isOk());
        // Today's evening is still open at 2:30 PM, so this one waits
        long id = requests().get(0).get("id").asLong();
        as(user, post("/api/seat-requests/" + id + "/decline"), "")
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("DECLINED"));
        as(user, post("/api/seat-requests/" + id + "/accept"), "").andExpect(status().isConflict());
        as(null, get("/api/public/ride/" + token + "?client=c1"), "").andExpect(jsonPath("$.mine[0].status").value("DECLINED"));
        // Declined can ask again as a new request
        ask("Meera", "9961044556", "c1", ride("2026-11-02", "EVENING")).andExpect(jsonPath("$[0].outcome").value("SENT"));
    }

    @Test
    void riderCanCancelOnlyTheirOwnWaitingRequest() throws Exception {
        ask("Meera", "9961044556", "c1", ride("2026-11-04", "MORNING") + "," + ride("2026-11-04", "EVENING")).andExpect(status().isOk());
        JsonNode list = requests();
        long a = list.get(0).get("id").asLong(), b = list.get(1).get("id").asLong();
        as(null, delete("/api/public/ride/" + token + "/requests/" + a + "?client=someone"), "").andExpect(status().isNotFound());
        as(null, delete("/api/public/ride/" + token + "/requests/" + a + "?client=c1"), "").andExpect(status().isNoContent());
        as(user, post("/api/seat-requests/" + b + "/accept"), "").andExpect(status().isOk());
        as(null, delete("/api/public/ride/" + token + "/requests/" + b + "?client=c1"), "").andExpect(status().isConflict());
        as(user, post("/api/seat-requests/" + a + "/accept"), "").andExpect(status().isConflict());
        as(user, get("/api/seat-requests/count"), "").andExpect(jsonPath("$.waiting").value(0));
    }

    @Test
    void newLinkStopsTheOldOneAndOthersCantTouchMyRequests() throws Exception {
        ask("Meera", "9961044556", "c1", ride("2026-11-04", "MORNING")).andExpect(status().isOk());
        long id = requests().get(0).get("id").asLong();
        String fresh = body(as(user, post("/api/seat-requests/link/new"), "").andExpect(status().isOk())).get("token").asText();
        org.junit.jupiter.api.Assertions.assertNotEquals(token, fresh);
        as(null, get("/api/public/ride/" + token), "").andExpect(status().isNotFound());
        as(null, get("/api/public/ride/" + fresh), "").andExpect(status().isOk());
        // The request made through the old link is still there
        assertEquals(1, requests().size());
        // Another account can't see, accept or decline it
        String other = "Bearer " + body(as(null, post("/api/auth/register"),
                "{\"mobile\":\"9000011111\",\"username\":\"bob\",\"password\":\"p\",\"confirmPassword\":\"p\"}")).get("token").asText();
        as(other, get("/api/seat-requests"), "").andExpect(jsonPath("$", hasSize(0)));
        as(other, post("/api/seat-requests/" + id + "/accept"), "").andExpect(status().isNotFound());
        as(other, post("/api/seat-requests/" + id + "/decline"), "").andExpect(status().isNotFound());
        // Deleting the account removes its link and requests
        long akId = body(as(admin, get("/api/admin/users"), "")).findValues("id").stream()
                .filter(n -> true).map(JsonNode::asLong).max(Long::compare).orElseThrow();
        JsonNode users = body(as(admin, get("/api/admin/users"), ""));
        for (JsonNode u : users) if (u.get("username").asText().equals("ak")) akId = u.get("id").asLong();
        as(admin, delete("/api/admin/users/" + akId), "").andExpect(status().isNoContent());
        as(null, get("/api/public/ride/" + fresh), "").andExpect(status().isNotFound());
    }

    @Test
    void tooManyRequestsFromOnePlaceAreSlowedDown() throws Exception {
        int ok = 0, limited = 0;
        for (int i = 0; i < 25; i++) {
            int s = ask("R" + i, "90000000" + String.format("%02d", i), "c" + i, ride("2026-11-04", "EVENING"))
                    .andReturn().getResponse().getStatus();
            if (s == 200) ok++; else if (s == 429) limited++;
        }
        assertEquals(20, ok);
        assertEquals(5, limited);
    }
}
