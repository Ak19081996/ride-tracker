package com.ridetracker.trip;

import com.ridetracker.trip.TripDtos.PaymentRequest;
import com.ridetracker.trip.TripDtos.TripRequest;
import com.ridetracker.trip.TripDtos.TripResponse;
import com.ridetracker.user.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/trips")
public class TripController {

    private final TripService service;

    public TripController(TripService service) {
        this.service = service;
    }

    /** Trips between two dates (inclusive), e.g. /api/trips?from=2026-12-01&to=2026-12-31 */
    @GetMapping
    public List<TripResponse> list(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return service.list(CurrentUser.id(jwt), from, to);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public TripResponse create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody TripRequest req) {
        return service.create(CurrentUser.id(jwt), req, false);
    }

    @PutMapping("/{id}")
    public TripResponse update(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id,
                               @Valid @RequestBody TripRequest req) {
        return service.update(CurrentUser.id(jwt), id, req, false);
    }

    /** Moves a trip to another day (drag and drop on the calendar): { "date": "2026-12-18" } */
    @PutMapping("/{id}/move")
    public TripResponse move(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id,
                             @Valid @RequestBody TripDtos.MoveRequest req) {
        return service.move(CurrentUser.id(jwt), id, req.date(), false);
    }

    /** Marks a WhatsApp rider on the trip as paid: { "name": "Arun", "paid": true }. Paid can't be undone here. */
    @PutMapping("/{id}/paid")
    public TripResponse setPaid(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id,
                                @Valid @RequestBody PaymentRequest req) {
        return service.setPaid(CurrentUser.id(jwt), id, req, false);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
        service.delete(CurrentUser.id(jwt), id, false);
    }
}
