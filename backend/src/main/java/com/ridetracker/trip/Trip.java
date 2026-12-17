package com.ridetracker.trip;

import com.ridetracker.rider.Rider;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** One drive: a date plus morning or evening. Only one trip per date and slot. */
@Entity
@Table(name = "trip", uniqueConstraints = @UniqueConstraint(columnNames = {"trip_date", "slot"}))
public class Trip {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "trip_date", nullable = false)
    private LocalDate date;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private TripSlot slot;

    @ManyToMany
    @JoinTable(name = "trip_rider",
            joinColumns = @JoinColumn(name = "trip_id"),
            inverseJoinColumns = @JoinColumn(name = "rider_id"))
    @OrderColumn(name = "position")
    private List<Rider> riders = new ArrayList<>();

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    protected Trip() {}

    public Trip(LocalDate date, TripSlot slot) {
        this.date = date;
        this.slot = slot;
    }

    public Long getId() { return id; }
    public LocalDate getDate() { return date; }
    public void setDate(LocalDate date) { this.date = date; }
    public TripSlot getSlot() { return slot; }
    public void setSlot(TripSlot slot) { this.slot = slot; }
    public List<Rider> getRiders() { return riders; }
    public Instant getCreatedAt() { return createdAt; }
}
