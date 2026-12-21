package com.ridetracker.trip;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.ridetracker.rider.Rider;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.List;

public final class TripDtos {
    private TripDtos() {}

    /** A person on a trip. Phone is optional; when given it is saved for that person. */
    public record RiderInput(
            @Size(max = 80) String name,
            @Size(max = 25) String phone,
            /** Also keep this person in the People list. Missing means yes. */
            Boolean save) {

        public RiderInput(String name, String phone) {
            this(name, phone, null);
        }

        /** Also accept a plain name, as older clients sent: "riders": ["Arun"]. */
        @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
        public static RiderInput ofName(String name) {
            return new RiderInput(name, null);
        }

        @JsonCreator(mode = JsonCreator.Mode.PROPERTIES)
        public static RiderInput of(@com.fasterxml.jackson.annotation.JsonProperty("name") String name,
                                    @com.fasterxml.jackson.annotation.JsonProperty("phone") String phone,
                                    @com.fasterxml.jackson.annotation.JsonProperty("save") Boolean save) {
            return new RiderInput(name, phone, save);
        }
    }

    public record TripRequest(
            @NotNull LocalDate date,
            @NotNull TripSlot slot,
            /** People who joined through WhatsApp or directly: named, phone optional. */
            List<@Valid @NotNull RiderInput> riders,
            /** How many joined through the Quick Ride app (already paid there). */
            @Min(0) @Max(20) Integer quickRide) {

        public List<RiderInput> ridersOrEmpty() { return riders == null ? List.of() : riders; }
        public int quickRideOrZero() { return quickRide == null ? 0 : quickRide; }
    }

    /** A named rider on a trip, and whether they have paid for it. */
    public record RiderView(String name, String phone, boolean paid) {
        static RiderView of(Trip t, Rider r) {
            return new RiderView(r.getName(), r.getPhone(), t.isPaid(r));
        }
    }

    /** Marks one named rider on a trip as paid or not paid. */
    /** Moves a trip to another day, keeping its riders, slot and payments: { "date": "2026-12-18" } */
    public record MoveRequest(@NotNull LocalDate date) {}

    public record PaymentRequest(@NotNull @Size(max = 80) String name, @NotNull Boolean paid) {}

    /** One ride being paid for, with how much was received for it. */
    public record PaidItem(@NotNull Long tripId, @NotNull @Size(max = 80) String name,
                           @NotNull @jakarta.validation.constraints.DecimalMin(value = "0.01", message = "Enter an amount")
                           @jakarta.validation.constraints.DecimalMax(value = "100000", message = "That amount is too large")
                           java.math.BigDecimal amount) {}

    /** Marks rides as paid and records the money received: one "Mark as paid" in the app. */
    public record RecordPaymentRequest(@NotNull(message = "Choose the date received") LocalDate receivedOn,
                                       @NotNull @Size(min = 1, max = 200, message = "Pick at least one ride")
                                       List<@Valid @NotNull PaidItem> items) {}

    /** One ride's payment in the Tracker. Rows with the same batch were received together. */
    public record PaymentView(Long id, String batch, LocalDate receivedOn, java.math.BigDecimal amount,
                              Long tripId, LocalDate date, TripSlot slot, String name) {}

    /** A ride marked paid before amounts were recorded. */
    public record UnrecordedView(Long tripId, LocalDate date, TripSlot slot, String name) {}

    public record TripResponse(Long id, LocalDate date, TripSlot slot, List<RiderView> riders, int quickRide) {
        static TripResponse of(Trip t) {
            return new TripResponse(t.getId(), t.getDate(), t.getSlot(),
                    t.getRiders().stream().map(r -> RiderView.of(t, r)).toList(), t.getQuickRide());
        }
    }
}
