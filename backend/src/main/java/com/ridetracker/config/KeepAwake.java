package com.ridetracker.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.core.env.Environment;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

/**
 * Render's free plan stops the app after 15 minutes without visits from outside.
 * On Render (which sets RENDER_EXTERNAL_URL), the app visits its own public address
 * every 10 minutes, so it stays up around the clock. Turn off with APP_KEEP_AWAKE=false.
 */
@Configuration
@EnableScheduling
@ConditionalOnExpression("'${RENDER_EXTERNAL_URL:}' != '' && '${APP_KEEP_AWAKE:true}' != 'false'")
public class KeepAwake {

    private static final Logger log = LoggerFactory.getLogger(KeepAwake.class);

    private final URI health;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(30)).build();
    private int failures;

    public KeepAwake(Environment env) {
        String base = env.getProperty("RENDER_EXTERNAL_URL", "").replaceAll("/+$", "");
        this.health = URI.create(base + "/api/health");
        log.info("Keeping the app awake: visiting {} every 10 minutes", health);
    }

    @Scheduled(initialDelay = 60_000, fixedDelay = 600_000)
    void ping() {
        try {
            HttpRequest req = HttpRequest.newBuilder(health).timeout(Duration.ofSeconds(60))
                    .header("User-Agent", "ride-tracker-keep-awake").GET().build();
            int status = http.send(req, HttpResponse.BodyHandlers.discarding()).statusCode();
            if (status != 200) log.warn("Keep-awake visit got HTTP {}", status);
            else if (failures > 0) log.info("Keep-awake visit works again");
            failures = status == 200 ? 0 : failures + 1;
        } catch (Exception e) {
            failures++;
            log.warn("Keep-awake visit failed: {}", e.toString());
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
        }
    }
}
