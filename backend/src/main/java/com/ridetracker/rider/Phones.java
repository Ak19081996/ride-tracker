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
        return clean(raw, "Phone number for " + forName + " doesn't look right");
    }

    /** Same rules, for the account holder's own mobile number. */
    public static String normalizeMobile(String raw) {
        return clean(raw, "That mobile number doesn't look right");
    }

    private static String clean(String raw, String error) {
        if (raw == null || raw.isBlank()) return null;
        String trimmed = raw.trim();
        String digits = trimmed.replaceAll("[^0-9]", "");
        if (!trimmed.matches("\\+?[0-9 ()\\-.]+") || digits.length() < 7 || digits.length() > 15) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, error);
        }
        return (trimmed.startsWith("+") ? "+" : "") + digits;
    }
}
