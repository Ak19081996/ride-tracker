package com.ridetracker.admin;

import com.ridetracker.trip.TripDtos.PaymentRequest;
import com.ridetracker.trip.TripDtos.TripResponse;
import com.ridetracker.trip.TripService;
import com.ridetracker.user.AppUserRepository;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;

/**
 * "Act as user" for admins (SecurityConfig only lets ROLE_ADMIN reach /api/admin/**):
 * see one user's rides and set a payment back to not paid. Nothing else can be changed here.
 */
@RestController
@RequestMapping("/api/admin/users/{userId}/trips")
public class AdminTripController {

    private final TripService trips;
    private final AppUserRepository users;

    public AdminTripController(TripService trips, AppUserRepository users) {
        this.trips = trips;
        this.users = users;
    }

    @GetMapping
    public List<TripResponse> list(@PathVariable Long userId,
                                   @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                   @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        requireUser(userId);
        return trips.list(userId, from, to);
    }

    /** Only sets a payment back to not paid: { "name": "Arun", "paid": false } */
    @PutMapping("/{id}/paid")
    public TripResponse unpay(@PathVariable Long userId, @PathVariable Long id,
                              @Valid @RequestBody PaymentRequest req) {
        requireUser(userId);
        if (req.paid()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Admins can only mark a ride as not paid");
        }
        return trips.setPaid(userId, id, req, true);
    }

    private void requireUser(Long userId) {
        if (!users.existsById(userId)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found");
    }
}
