package com.ridetracker.admin;

import com.ridetracker.rider.RiderController.RiderDto;
import com.ridetracker.rider.RiderRepository;
import com.ridetracker.trip.TripDtos;
import com.ridetracker.trip.TripDtos.PaymentRequest;
import com.ridetracker.trip.TripDtos.TripRequest;
import com.ridetracker.trip.TripDtos.TripResponse;
import com.ridetracker.trip.TripService;
import com.ridetracker.user.AppUserRepository;
import jakarta.validation.Valid;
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
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;

/**
 * "Act as user" for admins (SecurityConfig only lets ROLE_ADMIN reach /api/admin/**).
 * An admin can change any of the user's rides, past or future: add, edit (including taking off
 * someone who has paid), move, delete, mark paid with an amount, and set a payment back to not paid.
 */
@RestController
@RequestMapping("/api/admin/users/{userId}")
public class AdminTripController {

    private final TripService trips;
    private final AppUserRepository users;
    private final RiderRepository riders;

    public AdminTripController(TripService trips, AppUserRepository users, RiderRepository riders) {
        this.trips = trips;
        this.users = users;
        this.riders = riders;
    }

    @GetMapping("/trips")
    public List<TripResponse> list(@PathVariable Long userId,
                                   @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                   @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        requireUser(userId);
        return trips.list(userId, from, to);
    }

    @PostMapping("/trips")
    @ResponseStatus(HttpStatus.CREATED)
    public TripResponse create(@PathVariable Long userId, @Valid @RequestBody TripRequest req) {
        requireUser(userId);
        return trips.create(userId, req, true);
    }

    @PutMapping("/trips/{id}")
    public TripResponse update(@PathVariable Long userId, @PathVariable Long id, @Valid @RequestBody TripRequest req) {
        requireUser(userId);
        return trips.update(userId, id, req, true);
    }

    @PutMapping("/trips/{id}/move")
    public TripResponse move(@PathVariable Long userId, @PathVariable Long id,
                             @Valid @RequestBody TripDtos.MoveRequest req) {
        requireUser(userId);
        return trips.move(userId, id, req.date(), true);
    }

    @DeleteMapping("/trips/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long userId, @PathVariable Long id) {
        requireUser(userId);
        trips.delete(userId, id, true);
    }

    /** { "name": "Arun", "paid": false } sets a payment back to not paid (and drops its amount). */
    @PutMapping("/trips/{id}/paid")
    public TripResponse setPaid(@PathVariable Long userId, @PathVariable Long id,
                                @Valid @RequestBody PaymentRequest req) {
        requireUser(userId);
        if (req.paid()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "To mark someone paid, record the amount");
        }
        return trips.setPaid(userId, id, req, true);
    }

    /** Marks rides paid with the amount received, as the user would. */
    @PostMapping("/payments")
    public List<TripResponse> recordPayment(@PathVariable Long userId,
                                            @Valid @RequestBody TripDtos.RecordPaymentRequest req) {
        requireUser(userId);
        return trips.recordPayment(userId, req);
    }

    /** Payments for the user's rides dated between two dates: their Ride history. */
    @GetMapping("/payments/rides")
    public List<TripDtos.PaymentView> ridePayments(@PathVariable Long userId,
                                                   @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                                   @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        requireUser(userId);
        return trips.ridePayments(userId, from, to);
    }

    /** The user's saved people, for picking riders when editing their rides. */
    @GetMapping("/riders")
    @org.springframework.transaction.annotation.Transactional(readOnly = true)
    public List<RiderDto> riders(@PathVariable Long userId) {
        requireUser(userId);
        return riders.findAllByOwnerIdAndHiddenFalseOrderByNameKeyAsc(userId).stream().map(RiderDto::of).toList();
    }

    private void requireUser(Long userId) {
        if (!users.existsById(userId)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found");
    }
}
