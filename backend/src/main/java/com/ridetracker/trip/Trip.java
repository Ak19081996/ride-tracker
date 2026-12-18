package com.ridetracker.trip;

import com.ridetracker.rider.Rider;
import com.ridetracker.user.AppUser;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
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
import org.hibernate.annotations.ColumnDefault;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Set;
import java.util.List;

/** One drive: a date plus morning or evening. Each user has at most one trip per date and slot. */
@Entity
@Table(name = "ride", uniqueConstraints = @UniqueConstraint(columnNames = {"owner_id", "trip_date", "slot"}))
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
    @JoinTable(name = "ride_person",
            joinColumns = @JoinColumn(name = "trip_id"),
            inverseJoinColumns = @JoinColumn(name = "person_id"))
    @OrderColumn(name = "position")
    private List<Rider> riders = new ArrayList<>();

    /** Ids of the named (WhatsApp) riders who have paid for this trip. Quick Ride riders pay in the app. */
    @ElementCollection
    @CollectionTable(name = "ride_paid", joinColumns = @JoinColumn(name = "trip_id"))
    @Column(name = "person_id", nullable = false)
    private Set<Long> paidRiderIds = new HashSet<>();

    /** How many people joined through the Quick Ride app. They pay in the app, so no name is kept. */
    @ColumnDefault("0")
    @Column(name = "quick_ride", nullable = false)
    private int quickRide;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @ManyToOne(optional = false)
    @JoinColumn(name = "owner_id", nullable = false)
    private AppUser owner;

    protected Trip() {}

    public Trip(AppUser owner, LocalDate date, TripSlot slot) {
        this.owner = owner;
        this.date = date;
        this.slot = slot;
    }

    public Long getId() { return id; }
    public LocalDate getDate() { return date; }
    public void setDate(LocalDate date) { this.date = date; }
    public TripSlot getSlot() { return slot; }
    public void setSlot(TripSlot slot) { this.slot = slot; }
    public List<Rider> getRiders() { return riders; }
    public Set<Long> getPaidRiderIds() { return paidRiderIds; }
    public boolean isPaid(Rider rider) { return paidRiderIds.contains(rider.getId()); }
    public int getQuickRide() { return quickRide; }
    public void setQuickRide(int quickRide) { this.quickRide = quickRide; }
    public Instant getCreatedAt() { return createdAt; }
}
