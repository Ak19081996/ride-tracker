package com.ridetracker.request;

import com.ridetracker.trip.TripSlot;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.time.LocalDate;

/** Someone asking, through the driver's link, for a seat on one ride. */
@Entity
@Table(name = "seat_request", indexes = {
        @Index(columnList = "owner_id, status"),
        @Index(columnList = "client_id")
})
public class SeatRequest {

    public enum Status { PENDING, ACCEPTED, DECLINED, CANCELLED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "owner_id", nullable = false)
    private Long ownerId;

    /** Random id kept on the rider's phone, so they can see and cancel their own requests. */
    @Column(name = "client_id", nullable = false, length = 64)
    private String clientId;

    @Column(nullable = false, length = 60)
    private String name;

    @Column(nullable = false, length = 20)
    private String phone;

    @Column(name = "ride_date", nullable = false)
    private LocalDate date;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private TripSlot slot;

    @Column(length = 80)
    private String pickup;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Status status = Status.PENDING;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "decided_at")
    private Instant decidedAt;

    /** Stops two taps (or two phones) deciding the same request at once. */
    @Version
    private long version;

    protected SeatRequest() {}

    public SeatRequest(Long ownerId, String clientId, String name, String phone, LocalDate date, TripSlot slot, String pickup) {
        this.ownerId = ownerId;
        this.clientId = clientId;
        this.name = name;
        this.phone = phone;
        this.date = date;
        this.slot = slot;
        this.pickup = pickup;
    }

    public void update(String clientId, String name, String pickup) {
        this.clientId = clientId;
        this.name = name;
        this.pickup = pickup;
        this.createdAt = Instant.now();
    }

    public void decide(Status status) {
        this.status = status;
        this.decidedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getOwnerId() { return ownerId; }
    public String getClientId() { return clientId; }
    public String getName() { return name; }
    public String getPhone() { return phone; }
    public LocalDate getDate() { return date; }
    public TripSlot getSlot() { return slot; }
    public String getPickup() { return pickup; }
    public Status getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getDecidedAt() { return decidedAt; }
}
