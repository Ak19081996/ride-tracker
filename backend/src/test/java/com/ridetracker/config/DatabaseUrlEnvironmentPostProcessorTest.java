package com.ridetracker.config;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class DatabaseUrlEnvironmentPostProcessorTest {

    @Test
    void convertsNeonStyleUrl() {
        Map<String, Object> p = DatabaseUrlEnvironmentPostProcessor.convert(
                "postgresql://ride_owner:p%40ss@ep-cool-1.ap-southeast-1.aws.neon.tech/ridetracker?sslmode=require&channel_binding=require");
        assertThat(p.get("spring.datasource.url"))
                .isEqualTo("jdbc:postgresql://ep-cool-1.ap-southeast-1.aws.neon.tech/ridetracker?sslmode=require");
        assertThat(p.get("spring.datasource.username")).isEqualTo("ride_owner");
        assertThat(p.get("spring.datasource.password")).isEqualTo("p@ss");
    }

    @Test
    void keepsPortAndAddsSsl() {
        Map<String, Object> p = DatabaseUrlEnvironmentPostProcessor.convert("postgres://u:pw@db.example.com:5433/app");
        assertThat(p.get("spring.datasource.url")).isEqualTo("jdbc:postgresql://db.example.com:5433/app?sslmode=require");
    }

    @Test
    void leavesJdbcUrlAlone() {
        assertThat(DatabaseUrlEnvironmentPostProcessor.convert("jdbc:h2:mem:x")).isEmpty();
        assertThat(DatabaseUrlEnvironmentPostProcessor.convert(null)).isEmpty();
    }

    @org.junit.jupiter.api.Test
    void refusesTemporaryDatabaseOnRender() {
        org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class,
                () -> DatabaseUrlEnvironmentPostProcessor.requirePermanentDatabaseOnRender("true", null, null));
        org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class,
                () -> DatabaseUrlEnvironmentPostProcessor.requirePermanentDatabaseOnRender("true", "  ", null));
        // fine: a database is set, not on Render, or explicitly allowed
        DatabaseUrlEnvironmentPostProcessor.requirePermanentDatabaseOnRender("true", "postgresql://u:p@h/db", null);
        DatabaseUrlEnvironmentPostProcessor.requirePermanentDatabaseOnRender(null, null, null);
        DatabaseUrlEnvironmentPostProcessor.requirePermanentDatabaseOnRender("true", null, "true");
    }

    @org.junit.jupiter.api.Test
    void healthNamesTheDatabase() {
        org.junit.jupiter.api.Assertions.assertEquals("postgresql",
                HealthController.databaseKind("jdbc:postgresql://h/db?sslmode=require"));
        org.junit.jupiter.api.Assertions.assertEquals("temporary",
                HealthController.databaseKind("jdbc:h2:file:./data/x"));
    }

    @org.junit.jupiter.api.Test
    void requiresJwtSecretOnRender() {
        org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class,
                () -> DatabaseUrlEnvironmentPostProcessor.requireJwtSecretOnRender("true", null));
        org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class,
                () -> DatabaseUrlEnvironmentPostProcessor.requireJwtSecretOnRender("true", "short"));
        DatabaseUrlEnvironmentPostProcessor.requireJwtSecretOnRender("true", "x".repeat(40));
        DatabaseUrlEnvironmentPostProcessor.requireJwtSecretOnRender(null, null);
    }
}
