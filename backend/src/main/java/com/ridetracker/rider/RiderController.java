package com.ridetracker.rider;

import com.ridetracker.trip.TripRepository;
import com.ridetracker.user.AppUserRepository;
import com.ridetracker.user.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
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

import java.util.List;

/** The People list: saved names and phone numbers. */
@RestController
@RequestMapping("/api/riders")
public class RiderController {

    public record RiderDto(Long id, String name, String phone) {
        public static RiderDto of(Rider r) {
            return new RiderDto(r.getId(), r.getName(), r.getPhone());
        }
    }

    public record PersonRequest(
            @NotBlank(message = "Enter a name") @Size(max = 80) String name,
            @Size(max = 25) String phone) {}

    private final RiderRepository riders;
    private final TripRepository trips;
    private final AppUserRepository users;

    public RiderController(RiderRepository riders, TripRepository trips, AppUserRepository users) {
        this.riders = riders;
        this.trips = trips;
        this.users = users;
    }

    /** Saved people, A to Z. */
    @GetMapping
    @Transactional(readOnly = true)
    public List<RiderDto> list(@AuthenticationPrincipal Jwt jwt) {
        return riders.findAllByOwnerIdAndHiddenFalseOrderByNameKeyAsc(CurrentUser.id(jwt)).stream()
                .map(RiderDto::of).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public RiderDto create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody PersonRequest req) {
        Long userId = CurrentUser.id(jwt);
        String name = clean(req.name());
        String phone = Phones.normalize(req.phone(), name);
        Rider rider = riders.findByOwnerIdAndNameKey(userId, Rider.keyOf(name)).map(existing -> {
            if (!existing.isHidden()) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, existing.getName() + " is already saved");
            }
            existing.setHidden(false); // was removed earlier; bring them back
            existing.setName(name);
            return existing;
        }).orElseGet(() -> riders.save(new Rider(users.findById(userId).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please log in again")), name)));
        if (phone != null) rider.setPhone(phone);
        return RiderDto.of(rider);
    }

    /** Changes a name or phone. A new name also shows on that person's past trips. */
    @PutMapping("/{id}")
    @Transactional
    public RiderDto update(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id,
                           @Valid @RequestBody PersonRequest req) {
        Long userId = CurrentUser.id(jwt);
        Rider rider = find(userId, id);
        String name = clean(req.name());
        riders.findByOwnerIdAndNameKey(userId, Rider.keyOf(name))
                .filter(other -> !other.getId().equals(id))
                .ifPresent(other -> {
                    if (other.isHidden() && !trips.isRiderOnAnyTrip(other.getId())) {
                        riders.delete(other);
                        riders.flush();
                    } else {
                        throw new ResponseStatusException(HttpStatus.CONFLICT,
                                "Someone called " + other.getName() + " is already saved");
                    }
                });
        rider.setName(name);
        rider.setPhone(Phones.normalize(req.phone(), name));
        return RiderDto.of(rider);
    }

    /** Removes someone from the People list. Their past trips keep their name. */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
        Rider rider = find(CurrentUser.id(jwt), id);
        if (trips.isRiderOnAnyTrip(rider.getId())) rider.setHidden(true);
        else riders.delete(rider);
    }

    private Rider find(Long userId, Long id) {
        return riders.findByIdAndOwnerId(id, userId).filter(r -> !r.isHidden()).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Person not found"));
    }

    private static String clean(String name) {
        return name.trim().replaceAll("\\s+", " ");
    }
}
