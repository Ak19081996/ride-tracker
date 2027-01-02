package com.ridetracker.admin;

import com.ridetracker.rider.Phones;
import com.ridetracker.rider.RiderRepository;
import com.ridetracker.trip.PaymentRepository;
import com.ridetracker.trip.TripRepository;
import com.ridetracker.user.AppUser;
import com.ridetracker.user.AppUserRepository;
import com.ridetracker.user.CurrentUser;
import com.ridetracker.user.Role;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;

/**
 * Account management for admins (SecurityConfig only lets ROLE_ADMIN reach /api/admin/**).
 * Passwords are stored as one-way hashes, so they can be reset here but never shown.
 */
@RestController
@RequestMapping("/api/admin/users")
public class AdminController {

    public record UserView(Long id, String username, String mobile, Role role, Instant createdAt,
                           long trips, long people) {}

    public record NewUserRequest(
            @NotBlank(message = "Enter a username") @Size(max = 255) String username,
            String mobile,
            @NotEmpty(message = "Enter a password") @Size(max = 1000) String password,
            Role role) {}

    public record PasswordRequest(
            @NotEmpty(message = "Enter a new password") @Size(max = 1000) String password,
            @NotEmpty(message = "Confirm the new password") @Size(max = 1000) String confirmPassword) {}

    public record RoleRequest(@NotNull Role role) {}

    private final AppUserRepository users;
    private final TripRepository trips;
    private final RiderRepository riders;
    private final PaymentRepository payments;
    private final PasswordEncoder encoder;
    private final com.ridetracker.account.UserQrRepository qrs;
    private final com.ridetracker.request.SeatRequestRepository seatRequests;
    private final com.ridetracker.request.RequestLinkRepository requestLinks;
    private final com.ridetracker.request.SharedRideRepository sharedRides;

    public AdminController(AppUserRepository users, TripRepository trips, RiderRepository riders,
                           PaymentRepository payments, PasswordEncoder encoder,
                           com.ridetracker.account.UserQrRepository qrs,
                           com.ridetracker.request.SeatRequestRepository seatRequests,
                           com.ridetracker.request.RequestLinkRepository requestLinks,
                           com.ridetracker.request.SharedRideRepository sharedRides) {
        this.sharedRides = sharedRides;
        this.qrs = qrs;
        this.seatRequests = seatRequests;
        this.requestLinks = requestLinks;
        this.users = users;
        this.trips = trips;
        this.riders = riders;
        this.payments = payments;
        this.encoder = encoder;
    }

    /** Every account: admins first, then A to Z. */
    @GetMapping
    @Transactional(readOnly = true)
    public List<UserView> list() {
        return users.findAll().stream()
                .sorted(Comparator.comparing((AppUser u) -> u.isAdmin() ? 0 : 1)
                        .thenComparing(u -> AppUser.keyOf(u.getUsername())))
                .map(this::view)
                .toList();
    }

    /** Adds an account (ordinary users can also sign themselves up on the login page). */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public UserView create(@Valid @RequestBody NewUserRequest req) {
        String username = req.username().trim();
        if (users.existsByUsernameKey(AppUser.keyOf(username))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That username is taken");
        }
        String mobile = req.mobile() == null || req.mobile().isBlank() ? null : Phones.normalizeMobile(req.mobile());
        AppUser user = new AppUser(username, mobile, encoder.encode(req.password()));
        user.setRole(req.role() == null ? Role.USER : req.role());
        return view(users.saveAndFlush(user));
    }

    /** Sets a new password for any account, including your own. */
    @PutMapping("/{id}/password")
    @Transactional
    public UserView setPassword(@PathVariable Long id, @Valid @RequestBody PasswordRequest req) {
        if (!req.password().equals(req.confirmPassword())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Passwords don't match");
        }
        AppUser user = find(id);
        user.setPasswordHash(encoder.encode(req.password()));
        return view(user);
    }

    @PutMapping("/{id}/role")
    @Transactional
    public UserView setRole(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id,
                            @Valid @RequestBody RoleRequest req) {
        AppUser user = find(id);
        if (user.getId().equals(CurrentUser.id(jwt)) && req.role() != Role.ADMIN) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "You can't remove your own admin role. Ask another admin.");
        }
        user.setRole(req.role());
        return view(user);
    }

    /** Deletes an account with all its trips, people and payments. */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
        AppUser user = find(id);
        if (user.getId().equals(CurrentUser.id(jwt))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You can't delete your own account");
        }
        payments.deleteByOwnerId(id);
        trips.deleteAll(trips.findByOwnerId(id));
        trips.flush();
        riders.deleteAll(riders.findByOwnerId(id));
        riders.flush();
        qrs.findById(id).ifPresent(qrs::delete);
        seatRequests.deleteByOwnerId(id);
        sharedRides.deleteByOwnerId(id);
        requestLinks.findById(id).ifPresent(requestLinks::delete);
        users.delete(user);
    }

    private AppUser find(Long id) {
        return users.findById(id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Account not found"));
    }

    private UserView view(AppUser u) {
        return new UserView(u.getId(), u.getUsername(), u.getMobile(), u.getRole(), u.getCreatedAt(),
                trips.countByOwnerId(u.getId()), riders.countByOwnerIdAndHiddenFalse(u.getId()));
    }
}
