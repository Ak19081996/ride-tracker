package com.ridetracker.request;

import com.ridetracker.trip.TripSlot;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;

public interface SeatRequestRepository extends JpaRepository<SeatRequest, Long> {

    List<SeatRequest> findByOwnerIdAndStatus(Long ownerId, SeatRequest.Status status);

    /** Decided recently, or still waiting: what the driver's list shows. */
    List<SeatRequest> findByOwnerIdAndStatusOrOwnerIdAndDecidedAtAfter(Long ownerId, SeatRequest.Status status,
                                                                      Long ownerId2, Instant after);

    List<SeatRequest> findByOwnerIdAndClientIdAndDateGreaterThanEqual(Long ownerId, String clientId, LocalDate from);

    List<SeatRequest> findByOwnerIdAndDateAndSlotAndStatusIn(Long ownerId, LocalDate date, TripSlot slot,
                                                            Collection<SeatRequest.Status> statuses);

    void deleteByOwnerId(Long ownerId);
}
