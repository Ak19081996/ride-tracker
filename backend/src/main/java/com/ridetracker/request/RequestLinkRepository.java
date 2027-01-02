package com.ridetracker.request;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface RequestLinkRepository extends JpaRepository<RequestLink, Long> {
    Optional<RequestLink> findByToken(String token);
}
