package com.ridetracker.config;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * Lets DATABASE_URL be given the way hosting providers (Neon, Render, Supabase…) show it:
 * {@code postgresql://user:password@host/dbname?sslmode=require}.
 * It is turned into the JDBC URL, username and password Spring expects.
 * A value that already starts with {@code jdbc:} is left alone.
 */
public class DatabaseUrlEnvironmentPostProcessor implements EnvironmentPostProcessor {

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment env, SpringApplication app) {
        String raw = env.getProperty("DATABASE_URL");
        requirePermanentDatabaseOnRender(env.getProperty("RENDER"), raw, env.getProperty("APP_ALLOW_TEMPORARY_DATABASE"));
        requireJwtSecretOnRender(env.getProperty("RENDER"), env.getProperty("APP_JWT_SECRET"));
        Map<String, Object> props = convert(raw);
        if (!props.isEmpty()) {
            env.getPropertySources().addFirst(new MapPropertySource("databaseUrl", props));
        }
    }

    /**
     * On Render the server's disk is wiped on every deploy and restart, so a database file there
     * loses every account, trip and payment. Refuse to start instead of losing data quietly.
     * (Render keeps the previous deploy running when a new one fails to start.)
     */
    static void requirePermanentDatabaseOnRender(String render, String databaseUrl, String allowTemporary) {
        boolean onRender = "true".equalsIgnoreCase(render);
        boolean hasDatabase = databaseUrl != null && !databaseUrl.isBlank();
        if (onRender && !hasDatabase && !"true".equalsIgnoreCase(allowTemporary)) {
            throw new IllegalStateException("DATABASE_URL is not set. On Render the app's own disk is wiped on every"
                    + " deploy, so accounts, trips and payments would be lost. In Render -> ride-tracker -> Environment,"
                    + " add DATABASE_URL with your Neon connection string (postgresql://...) and redeploy.");
        }
    }

    /**
     * The fallback secret in application.yml is public (it is in the repository), so anyone could
     * sign their own login tokens with it. On Render a real secret is required.
     */
    static void requireJwtSecretOnRender(String render, String jwtSecret) {
        if ("true".equalsIgnoreCase(render) && (jwtSecret == null || jwtSecret.trim().length() < 32)) {
            throw new IllegalStateException("APP_JWT_SECRET is not set (or shorter than 32 characters)."
                    + " In Render -> ride-tracker -> Environment, add APP_JWT_SECRET with a long random value.");
        }
    }

    static Map<String, Object> convert(String raw) {
        Map<String, Object> props = new HashMap<>();
        if (raw == null || !(raw.startsWith("postgres://") || raw.startsWith("postgresql://"))) {
            return props;
        }
        URI uri = URI.create(raw.trim());
        StringBuilder jdbc = new StringBuilder("jdbc:postgresql://").append(uri.getHost());
        if (uri.getPort() > 0) jdbc.append(':').append(uri.getPort());
        jdbc.append(uri.getRawPath() == null || uri.getRawPath().isEmpty() ? "/postgres" : uri.getRawPath());
        String query = uri.getRawQuery();
        // channel_binding is a libpq option the Java driver does not accept.
        if (query != null) {
            query = String.join("&", java.util.Arrays.stream(query.split("&"))
                    .filter(p -> !p.startsWith("channel_binding="))
                    .toList());
        }
        if (query == null || query.isEmpty()) query = "sslmode=require";
        jdbc.append('?').append(query);
        props.put("spring.datasource.url", jdbc.toString());

        String userInfo = uri.getRawUserInfo();
        if (userInfo != null) {
            String[] parts = userInfo.split(":", 2);
            props.put("spring.datasource.username", decode(parts[0]));
            if (parts.length > 1) props.put("spring.datasource.password", decode(parts[1]));
        }
        return props;
    }

    private static String decode(String s) {
        return URLDecoder.decode(s, StandardCharsets.UTF_8);
    }
}
