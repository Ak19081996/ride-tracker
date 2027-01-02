package com.ridetracker.request;

import com.ridetracker.trip.TripSlot;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;

public interface SharedRideRepository extends JpaRepository<SharedRide, Long> {
    List<SharedRide> findByOwnerIdAndDateBetween(Long ownerId, LocalDate from, LocalDate to);
    boolean existsByOwnerIdAndDateAndSlot(Long ownerId, LocalDate date, TripSlot slot);
    void deleteByOwnerId(Long ownerId);
}
