package com.ridetracker.trip;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;

/**
 * When a normal user may still add or change a ride, in India time:
 * a morning ride until 1 PM on its day, an evening ride until 8 PM, never on a past day.
 * Admins (Act as user) are not limited.
 */
@Component
public class SlotRules {

    public static final ZoneId INDIA = ZoneId.of("Asia/Kolkata");
    public static final LocalTime MORNING_CLOSES = LocalTime.of(13, 0);
    public static final LocalTime EVENING_CLOSES = LocalTime.of(20, 0);

    private final Clock clock;

    @org.springframework.beans.factory.annotation.Autowired
    public SlotRules(@Value("${app.clock:}") String fixedInstant) {
        // app.clock (an ISO instant) pins "now", for tests.
        this.clock = fixedInstant == null || fixedInstant.isBlank()
                ? Clock.system(INDIA)
                : Clock.fixed(Instant.parse(fixedInstant), INDIA);
    }

    SlotRules(Clock clock) {
        this.clock = clock;
    }

    /** Today in India. */
    public LocalDate today() {
        return LocalDate.now(clock);
    }

    public boolean isOpen(LocalDate date, TripSlot slot) {
        LocalDateTime now = LocalDateTime.now(clock);
        LocalDate today = now.toLocalDate();
        if (date.isAfter(today)) return true;
        if (date.isBefore(today)) return false;
        return now.toLocalTime().isBefore(slot == TripSlot.MORNING ? MORNING_CLOSES : EVENING_CLOSES);
    }

    /** Why a slot is closed, for the error message. */
    public String closedMessage(LocalDate date, TripSlot slot) {
        if (date.isBefore(LocalDate.now(clock))) {
            return "Past rides can't be added or changed. Ask an admin if something needs fixing.";
        }
        return slot == TripSlot.MORNING
                ? "Morning rides can only be added or changed until 1 PM on the day."
                : "Evening rides can only be added or changed until 8 PM on the day.";
    }
}
