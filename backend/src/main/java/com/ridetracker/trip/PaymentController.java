package com.ridetracker.trip;

import com.ridetracker.trip.TripDtos.PaymentView;
import com.ridetracker.trip.TripDtos.RecordPaymentRequest;
import com.ridetracker.trip.TripDtos.TripResponse;
import com.ridetracker.trip.TripDtos.UnrecordedView;
import com.ridetracker.user.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/** Money received for rides: the Tracker tab. */
@RestController
@RequestMapping("/api/payments")
public class PaymentController {

    private final TripService service;

    public PaymentController(TripService service) {
        this.service = service;
    }

    /** Marks rides paid with the amount received:
     *  { "receivedOn": "2026-12-21", "items": [{ "tripId": 4, "name": "Arun", "amount": 120 }] } */
    @PostMapping
    public List<TripResponse> record(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody RecordPaymentRequest req) {
        return service.recordPayment(CurrentUser.id(jwt), req);
    }

    /** Money received between two dates (inclusive), e.g. /api/payments?from=2026-12-01&to=2026-12-21 */
    @GetMapping
    public List<PaymentView> list(@AuthenticationPrincipal Jwt jwt,
                                  @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                  @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return service.payments(CurrentUser.id(jwt), from, to);
    }

    /** Payments for rides dated between two dates (inclusive): Ride history. */
    @GetMapping("/rides")
    public List<PaymentView> forRides(@AuthenticationPrincipal Jwt jwt,
                                      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return service.ridePayments(CurrentUser.id(jwt), from, to);
    }

    /** Rides marked paid before amounts were recorded. */
    @GetMapping("/unrecorded")
    public List<UnrecordedView> unrecorded(@AuthenticationPrincipal Jwt jwt) {
        return service.unrecorded(CurrentUser.id(jwt));
    }
}
