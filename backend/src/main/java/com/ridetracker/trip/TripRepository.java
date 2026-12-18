package com.ridetracker.trip;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface TripRepository extends JpaRepository<Trip, Long> {

    @EntityGraph(attributePaths = "riders")
    List<Trip> findByOwnerIdAndDateBetween(Long ownerId, LocalDate from, LocalDate to);

    Optional<Trip> findByOwnerIdAndDateAndSlot(Long ownerId, LocalDate date, TripSlot slot);

    Optional<Trip> findByIdAndOwnerId(Long id, Long ownerId);

    List<Trip> findByOwnerId(Long ownerId);

    long countByOwnerId(Long ownerId);

    /** Whether any trip names this person. */
    @org.springframework.data.jpa.repository.Query("select count(t) > 0 from Trip t join t.riders r where r.id = :riderId")
    boolean isRiderOnAnyTrip(@org.springframework.data.repository.query.Param("riderId") Long riderId);
}
