package com.ridetracker.request;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;

/** A driver's "ask for a seat" link: a code nobody can guess, whether it works, and its settings. */
@Entity
@Table(name = "request_link")
public class RequestLink {

    private static final SecureRandom RANDOM = new SecureRandom();

    @Id
    @Column(name = "owner_id")
    private Long ownerId;

    @Column(nullable = false, unique = true, length = 40)
    private String token;

    @Column(nullable = false)
    private boolean enabled = true;

    @Column(name = "days_ahead", nullable = false)
    private int daysAhead = 7;

    @Column(nullable = false)
    private int seats = 3;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    protected RequestLink() {}

    public RequestLink(Long ownerId) {
        this.ownerId = ownerId;
        this.token = newToken();
    }

    /** 128 random bits, URL-safe. */
    static String newToken() {
        byte[] b = new byte[16];
        RANDOM.nextBytes(b);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
    }

    public void rotate() { this.token = newToken(); }

    public Long getOwnerId() { return ownerId; }
    public String getToken() { return token; }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public int getDaysAhead() { return daysAhead; }
    public void setDaysAhead(int daysAhead) { this.daysAhead = daysAhead; }
    public int getSeats() { return seats; }
    public void setSeats(int seats) { this.seats = seats; }
}
