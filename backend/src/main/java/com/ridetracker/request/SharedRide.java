package com.ridetracker.request;

import com.ridetracker.trip.TripSlot;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.time.Instant;
import java.time.LocalDate;

/** A ride the driver shared with the request link (Share seats): riders may ask for it even before anyone is on it. */
@Entity
@Table(name = "shared_ride", uniqueConstraints = @UniqueConstraint(columnNames = {"owner_id", "ride_date", "slot"}))
public class SharedRide {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "owner_id", nullable = false)
    private Long ownerId;

    @Column(name = "ride_date", nullable = false)
    private LocalDate date;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private TripSlot slot;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    protected SharedRide() {}

    public SharedRide(Long ownerId, LocalDate date, TripSlot slot) {
        this.ownerId = ownerId;
        this.date = date;
        this.slot = slot;
    }

    public LocalDate getDate() { return date; }
    public TripSlot getSlot() { return slot; }
}
