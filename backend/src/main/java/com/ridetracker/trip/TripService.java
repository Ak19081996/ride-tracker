package com.ridetracker.trip;

import com.ridetracker.rider.Phones;
import com.ridetracker.rider.Rider;
import com.ridetracker.rider.RiderRepository;
import com.ridetracker.trip.TripDtos.RiderInput;
import com.ridetracker.trip.TripDtos.TripRequest;
import com.ridetracker.trip.TripDtos.TripResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class TripService {

    private final TripRepository trips;
    private final RiderRepository riders;

    public TripService(TripRepository trips, RiderRepository riders) {
        this.trips = trips;
        this.riders = riders;
    }

    @Transactional(readOnly = true)
    public List<TripResponse> list(LocalDate from, LocalDate to) {
        if (to.isBefore(from)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "'to' is before 'from'");
        }
        return trips.findByDateBetween(from, to).stream()
                .sorted(Comparator.comparing(Trip::getDate).thenComparing(Trip::getSlot))
                .map(TripResponse::of).toList();
    }

    @Transactional
    public TripResponse create(TripRequest req) {
        trips.findByDateAndSlot(req.date(), req.slot()).ifPresent(t -> {
            throw duplicate(req);
        });
        Trip trip = new Trip(req.date(), req.slot());
        trip.getRiders().addAll(resolveRiders(req.riders()));
        return TripResponse.of(trips.save(trip));
    }

    @Transactional
    public TripResponse update(Long id, TripRequest req) {
        Trip trip = find(id);
        trips.findByDateAndSlot(req.date(), req.slot())
                .filter(other -> !other.getId().equals(id))
                .ifPresent(other -> { throw duplicate(req); });
        trip.setDate(req.date());
        trip.setSlot(req.slot());
        trip.getRiders().clear();
        trip.getRiders().addAll(resolveRiders(req.riders()));
        return TripResponse.of(trip);
    }

    @Transactional
    public void delete(Long id) {
        trips.delete(find(id));
    }

    private Trip find(Long id) {
        return trips.findById(id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Trip not found"));
    }

    private ResponseStatusException duplicate(TripRequest req) {
        String slot = req.slot() == TripSlot.MORNING ? "morning" : "evening";
        return new ResponseStatusException(HttpStatus.CONFLICT,
                "A " + slot + " trip already exists on " + req.date());
    }

    /**
     * Turns the people on a trip into Rider rows: reuses existing people (matched by name,
     * ignoring case), drops duplicates, and saves a phone number when one is given.
     */
    private List<Rider> resolveRiders(List<RiderInput> inputs) {
        Map<String, RiderInput> unique = new LinkedHashMap<>();
        for (RiderInput in : inputs) {
            if (in == null || in.name() == null) continue;
            String clean = in.name().trim().replaceAll("\\s+", " ");
            if (clean.isEmpty()) continue;
            String phone = Phones.normalize(in.phone(), clean);
            unique.merge(Rider.keyOf(clean), new RiderInput(clean, phone),
                    (first, dup) -> first.phone() != null ? first : new RiderInput(first.name(), dup.phone()));
        }
        if (unique.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Add at least one person");
        }
        return unique.entrySet().stream().map(e -> {
            RiderInput in = e.getValue();
            Rider rider = riders.findByNameKey(e.getKey())
                    .orElseGet(() -> riders.save(new Rider(in.name())));
            if (in.phone() != null) rider.setPhone(in.phone());
            return rider;
        }).toList();
    }
}
