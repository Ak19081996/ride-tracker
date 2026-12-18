package com.ridetracker.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.env.Environment;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class HealthController {

    private static final Logger log = LoggerFactory.getLogger(HealthController.class);

    private final String database;

    public HealthController(Environment env) {
        this.database = databaseKind(env.getProperty("spring.datasource.url", ""));
    }

    /** "postgresql" means data is kept across deploys; "temporary" means it is not. */
    @GetMapping("/api/health")
    Map<String, String> health() {
        return Map.of("status", "ok", "database", database);
    }

    @EventListener(ApplicationReadyEvent.class)
    void logDatabase() {
        if ("postgresql".equals(database)) {
            log.info("Saving data to PostgreSQL (kept across deploys).");
        } else {
            log.warn("Saving data to a temporary H2 file. It is lost if this server's disk is wiped."
                    + " Set DATABASE_URL to keep data.");
        }
    }

    static String databaseKind(String jdbcUrl) {
        if (jdbcUrl.startsWith("jdbc:postgresql:")) return "postgresql";
        if (jdbcUrl.startsWith("jdbc:h2:")) return "temporary";
        return "other";
    }
}
