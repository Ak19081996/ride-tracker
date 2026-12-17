package com.ridetracker.trip;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.List;

public final class TripDtos {
    private TripDtos() {}

    public record TripRequest(
            @NotNull LocalDate date,
            @NotNull TripSlot slot,
            @NotEmpty(message = "add at least one person")
            List<@Size(min = 1, max = 80) String> riders) {}

    public record TripResponse(Long id, LocalDate date, TripSlot slot, List<String> riders) {
        static TripResponse of(Trip t) {
            return new TripResponse(t.getId(), t.getDate(), t.getSlot(),
                    t.getRiders().stream().map(r -> r.getName()).toList());
        }
    }
}
