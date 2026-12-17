package com.ridetracker.trip;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface TripRepository extends JpaRepository<Trip, Long> {

    @EntityGraph(attributePaths = "riders")
    List<Trip> findByDateBetween(LocalDate from, LocalDate to);

    Optional<Trip> findByDateAndSlot(LocalDate date, TripSlot slot);
}
