package com.ridetracker.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

/**
 * Settings read from application.yml / environment variables.
 *
 * @param username       the single login allowed into the app
 * @param password       its password (plain text in config, hashed in memory at startup)
 * @param jwtSecret      secret used to sign login tokens (at least 32 characters)
 * @param tokenDays      how long a login stays valid
 * @param allowedOrigins frontend URLs allowed to call the API (CORS)
 */
@ConfigurationProperties(prefix = "app")
public record AppProperties(
        String username,
        String password,
        String jwtSecret,
        int tokenDays,
        List<String> allowedOrigins) {
}
