package com.ridetracker.user;

import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.server.ResponseStatusException;

/** Reads the logged-in user's id from the login token. */
public final class CurrentUser {
    private CurrentUser() {}

    public static Long id(Jwt jwt) {
        try {
            return Long.valueOf(jwt.getSubject());
        } catch (RuntimeException e) {
            // Tokens from before accounts existed: ask the person to log in again.
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please log in again");
        }
    }
}
