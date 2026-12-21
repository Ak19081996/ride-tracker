package com.ridetracker.trip;

import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface PaymentRepository extends JpaRepository<Payment, Long> {

    List<Payment> findByOwnerIdAndReceivedOnBetween(Long ownerId, LocalDate from, LocalDate to);

    List<Payment> findByOwnerId(Long ownerId);

    List<Payment> findByTripIdIn(Collection<Long> tripIds);

    Optional<Payment> findByTripIdAndRiderId(Long tripId, Long riderId);

    void deleteByOwnerId(Long ownerId);
}
