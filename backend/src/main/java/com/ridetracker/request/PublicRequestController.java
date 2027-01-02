package com.ridetracker.request;

import com.ridetracker.request.SeatRequestService.PublicInfo;
import com.ridetracker.request.SeatRequestService.SubmitRequest;
import com.ridetracker.request.SeatRequestService.SubmitResult;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

/** The rider's "ask for a seat" page. Needs no login: the link's code is the key. */
@RestController
@RequestMapping("/api/public/ride/{token}")
public class PublicRequestController {

    private final SeatRequestService service;
    private final RateLimiter limiter;

    public PublicRequestController(SeatRequestService service, RateLimiter limiter) {
        this.service = service;
        this.limiter = limiter;
    }

    @GetMapping
    public ResponseEntity<PublicInfo> info(@PathVariable String token, @RequestParam(required = false) String client,
                                           @RequestParam(required = false) String day,
                                           @RequestParam(required = false) String rides,
                                           HttpServletRequest http) {
        limit("view:" + ip(http), 120);
        java.time.LocalDate d = null;
        try {
            if (day != null && !day.isBlank()) d = java.time.LocalDate.parse(day.trim());
        } catch (java.time.format.DateTimeParseException ignored) {
            // a damaged link: show the planned rides only
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.info(token, client, d, rides));
    }

    @PostMapping("/requests")
    public List<SubmitResult> submit(@PathVariable String token, @Valid @RequestBody SubmitRequest req,
                                     HttpServletRequest http) {
        limit("send:" + ip(http), 20);
        limit("send-link:" + token, 60);
        return service.submit(token, req);
    }

    @DeleteMapping("/requests/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancel(@PathVariable String token, @PathVariable Long id, @RequestParam String client,
                       HttpServletRequest http) {
        limit("send:" + ip(http), 20);
        service.cancel(token, id, client);
    }

    private void limit(String key, int perHour) {
        if (!limiter.allow(key, perHour, 3_600_000L)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many tries. Please wait a while and try again.");
        }
    }

    /** Render puts the caller's address first in X-Forwarded-For. */
    private static String ip(HttpServletRequest http) {
        String fwd = http.getHeader("X-Forwarded-For");
        if (fwd != null && !fwd.isBlank()) return fwd.split(",")[0].trim();
        return http.getRemoteAddr();
    }
}
