package com.ridetracker.rider;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface RiderRepository extends JpaRepository<Rider, Long> {
    Optional<Rider> findByOwnerIdAndNameKey(Long ownerId, String nameKey);
    List<Rider> findAllByOwnerIdAndHiddenFalseOrderByNameKeyAsc(Long ownerId);
    Optional<Rider> findByIdAndOwnerId(Long id, Long ownerId);
    List<Rider> findByOwnerId(Long ownerId);
    long countByOwnerIdAndHiddenFalse(Long ownerId);
}
