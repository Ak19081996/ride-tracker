package com.ridetracker.trip;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

/**
 * Money received for one rider's ride. Rows saved together (one "Mark as paid") share a batch,
 * so the Tracker can show them as one payment. Trips and people are referred to by id only:
 * a trip with a paid rider can't be deleted and people on trips are never deleted.
 */
@Entity
@Table(name = "payment",
        uniqueConstraints = @UniqueConstraint(columnNames = {"trip_id", "person_id"}),
        indexes = @Index(columnList = "owner_id, received_on"))
public class Payment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "owner_id", nullable = false)
    private Long ownerId;

    @Column(name = "trip_id", nullable = false)
    private Long tripId;

    @Column(name = "person_id", nullable = false)
    private Long riderId;

    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal amount;

    @Column(name = "received_on", nullable = false)
    private LocalDate receivedOn;

    @Column(nullable = false, length = 36)
    private String batch;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    protected Payment() {}

    public Payment(Long ownerId, Long tripId, Long riderId, BigDecimal amount, LocalDate receivedOn, String batch) {
        this.ownerId = ownerId;
        this.tripId = tripId;
        this.riderId = riderId;
        this.amount = amount;
        this.receivedOn = receivedOn;
        this.batch = batch;
    }

    public Long getId() { return id; }
    public Long getOwnerId() { return ownerId; }
    public Long getTripId() { return tripId; }
    public Long getRiderId() { return riderId; }
    public BigDecimal getAmount() { return amount; }
    public LocalDate getReceivedOn() { return receivedOn; }
    public String getBatch() { return batch; }
    public Instant getCreatedAt() { return createdAt; }
}
