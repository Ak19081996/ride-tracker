package com.ridetracker;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Refreshing any app page (one or two levels deep) loads the app, not a 404. */
@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:spa-${random.uuid};DB_CLOSE_DELAY=-1")
@AutoConfigureMockMvc
class SpaRoutesTest {

    @Autowired MockMvc mvc;

    @Test
    void appPagesForwardToIndex() throws Exception {
        for (String page : new String[] {"/login", "/payments", "/admin", "/admin/act-as"}) {
            mvc.perform(get(page)).andExpect(status().isOk()).andExpect(forwardedUrl("/index.html"));
        }
    }

    @Test
    void apiPathsAreNotForwarded() throws Exception {
        mvc.perform(get("/api/nothing")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/health")).andExpect(status().isOk()).andExpect(forwardedUrl(null));
    }
}
