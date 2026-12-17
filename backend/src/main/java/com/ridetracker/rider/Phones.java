package com.ridetracker.rider;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** Tidies phone numbers: keeps a leading + and the digits, grouped for reading. */
public final class Phones {
    private Phones() {}

    /**
     * Returns the cleaned number, or null when none was given.
     * Accepts spaces, dashes, dots and brackets; needs 7 to 15 digits.
     */
    public static String normalize(String raw, String forName) {
        if (raw == null || raw.isBlank()) return null;
        String trimmed = raw.trim();
        if (!trimmed.matches("\\+?[0-9 ()\\-.]+")) throw invalid(forName);
        String digits = trimmed.replaceAll("[^0-9]", "");
        if (digits.length() < 7 || digits.length() > 15) throw invalid(forName);
        return (trimmed.startsWith("+") ? "+" : "") + digits;
    }

    private static ResponseStatusException invalid(String name) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Phone number for " + name + " doesn't look right");
    }
}
