package com.ridetracker.trip;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZonedDateTime;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SlotRulesTest {

    static SlotRules at(int hour, int minute) {
        ZonedDateTime now = ZonedDateTime.of(2026, 12, 21, hour, minute, 0, 0, SlotRules.INDIA);
        return new SlotRules(Clock.fixed(now.toInstant(), SlotRules.INDIA));
    }

    static final LocalDate TODAY = LocalDate.of(2026, 12, 21);

    @Test
    void morningClosesAt1pmAndEveningAt8pm() {
        assertTrue(at(12, 59).isOpen(TODAY, TripSlot.MORNING));
        assertFalse(at(13, 0).isOpen(TODAY, TripSlot.MORNING));
        assertTrue(at(15, 0).isOpen(TODAY, TripSlot.EVENING));
        assertTrue(at(19, 59).isOpen(TODAY, TripSlot.EVENING));
        assertFalse(at(20, 0).isOpen(TODAY, TripSlot.EVENING));
    }

    @Test
    void pastDaysAreClosedAndLaterDaysOpen() {
        assertFalse(at(6, 0).isOpen(TODAY.minusDays(1), TripSlot.EVENING));
        assertTrue(at(23, 0).isOpen(TODAY.plusDays(1), TripSlot.MORNING));
    }
}
