package com.ridetracker.trip;

import com.ridetracker.rider.Phones;
import com.ridetracker.rider.Rider;
import com.ridetracker.rider.RiderRepository;
import com.ridetracker.user.AppUser;
import com.ridetracker.user.AppUserRepository;
import com.ridetracker.trip.TripDtos.PaymentRequest;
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
    private final AppUserRepository users;
    private final PaymentRepository payments;
    private final SlotRules rules;

    public TripService(TripRepository trips, RiderRepository riders, AppUserRepository users, PaymentRepository payments,
                       SlotRules rules) {
        this.trips = trips;
        this.riders = riders;
        this.users = users;
        this.payments = payments;
        this.rules = rules;
    }

    /** Normal users can't touch a ride whose time has passed; admins can. */
    private void requireOpen(boolean admin, LocalDate date, TripSlot slot) {
        if (!admin && !rules.isOpen(date, slot)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, rules.closedMessage(date, slot));
        }
    }

    @Transactional(readOnly = true)
    public List<TripResponse> list(Long userId, LocalDate from, LocalDate to) {
        if (to.isBefore(from)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "'to' is before 'from'");
        }
        return trips.findByOwnerIdAndDateBetween(userId, from, to).stream()
                .sorted(Comparator.comparing(Trip::getDate).thenComparing(Trip::getSlot))
                .map(TripResponse::of).toList();
    }

    @Transactional
    public TripResponse create(Long userId, TripRequest req, boolean admin) {
        requireOpen(admin, req.date(), req.slot());
        AppUser owner = owner(userId);
        trips.findByOwnerIdAndDateAndSlot(userId, req.date(), req.slot()).ifPresent(t -> {
            throw duplicate(req);
        });
        Trip trip = new Trip(owner, req.date(), req.slot());
        trip.getRiders().addAll(resolveRiders(owner, req));
        trip.setQuickRide(req.quickRideOrZero());
        return TripResponse.of(trips.save(trip));
    }

    @Transactional
    public TripResponse update(Long userId, Long id, TripRequest req, boolean admin) {
        AppUser owner = owner(userId);
        Trip trip = find(userId, id);
        requireOpen(admin, trip.getDate(), trip.getSlot());
        requireOpen(admin, req.date(), req.slot());
        trips.findByOwnerIdAndDateAndSlot(userId, req.date(), req.slot())
                .filter(other -> !other.getId().equals(id))
                .ifPresent(other -> { throw duplicate(req); });
        List<Rider> newRiders = resolveRiders(owner, req);
        // Paid is final for users: someone who has paid stays on the trip. An admin may remove them,
        // which also removes their recorded payment.
        List<Long> keptIds = newRiders.stream().map(Rider::getId).toList();
        List<Rider> paidRemoved = trip.getRiders().stream()
                .filter(r -> trip.getPaidRiderIds().contains(r.getId()) && !keptIds.contains(r.getId()))
                .toList();
        if (!paidRemoved.isEmpty() && !admin) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, paidRemoved.get(0).getName()
                    + " has paid for this ride, so they can't be removed. Ask an admin if it's a mistake.");
        }
        paidRemoved.forEach(r -> payments.findByTripIdAndRiderId(trip.getId(), r.getId()).ifPresent(payments::delete));
        trip.setDate(req.date());
        trip.setSlot(req.slot());
        trip.getRiders().clear();
        trip.getRiders().addAll(newRiders);
        trip.setQuickRide(req.quickRideOrZero());
        trip.getPaidRiderIds().retainAll(keptIds);
        return TripResponse.of(trip);
    }

    /** Moves a trip to another day. Riders, Morning/Evening and who has paid stay the same. */
    @Transactional
    public TripResponse move(Long userId, Long id, LocalDate date, boolean admin) {
        Trip trip = find(userId, id);
        if (trip.getDate().equals(date)) return TripResponse.of(trip);
        requireOpen(admin, trip.getDate(), trip.getSlot());
        requireOpen(admin, date, trip.getSlot());
        trips.findByOwnerIdAndDateAndSlot(userId, date, trip.getSlot()).ifPresent(other -> {
            String slot = trip.getSlot() == TripSlot.MORNING ? "a morning" : "an evening";
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    date.format(java.time.format.DateTimeFormatter.ofPattern("EEE d MMM", java.util.Locale.ENGLISH))
                            + " already has " + slot + " ride");
        });
        trip.setDate(date);
        return TripResponse.of(trip);
    }

    /**
     * Marks a named rider on the trip as paid. Paid is final for the trip's owner:
     * only an admin (allowUnpay) can set it back to not paid.
     */
    @Transactional
    public TripResponse setPaid(Long userId, Long id, PaymentRequest req, boolean allowUnpay) {
        Trip trip = find(userId, id);
        String key = Rider.keyOf(req.name());
        Rider rider = trip.getRiders().stream()
                .filter(r -> r.getNameKey().equals(key))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        req.name().trim() + " isn't on this trip"));
        if (req.paid()) {
            trip.getPaidRiderIds().add(rider.getId());
        } else if (trip.getPaidRiderIds().contains(rider.getId())) {
            if (!allowUnpay) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                        rider.getName() + " has already paid. Paid can't be changed back; ask an admin if it's a mistake.");
            }
            trip.getPaidRiderIds().remove(rider.getId());
            // Its money no longer counts as received.
            payments.findByTripIdAndRiderId(trip.getId(), rider.getId()).ifPresent(payments::delete);
        }
        return TripResponse.of(trip);
    }

    /**
     * Marks each ride as paid and records the amount received, all or nothing.
     * A ride already paid can only get its amount added if none was recorded (paid before amounts existed).
     */
    @Transactional
    public List<TripResponse> recordPayment(Long userId, TripDtos.RecordPaymentRequest req) {
        String batch = java.util.UUID.randomUUID().toString();
        Map<Long, Trip> touched = new LinkedHashMap<>();
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (TripDtos.PaidItem item : req.items()) {
            Trip trip = touched.containsKey(item.tripId()) ? touched.get(item.tripId()) : find(userId, item.tripId());
            Rider rider = riderOn(trip, item.name());
            if (!seen.add(trip.getId() + ":" + rider.getId())) continue;
            if (payments.findByTripIdAndRiderId(trip.getId(), rider.getId()).isPresent()) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        rider.getName() + "'s payment for " + trip.getDate() + " is already recorded");
            }
            trip.getPaidRiderIds().add(rider.getId());
            payments.save(new Payment(userId, trip.getId(), rider.getId(),
                    item.amount().setScale(2, java.math.RoundingMode.HALF_UP), req.receivedOn(), batch));
            touched.put(trip.getId(), trip);
        }
        return touched.values().stream().map(TripResponse::of).toList();
    }

    /** Money received between two dates (inclusive), newest first. */
    @Transactional(readOnly = true)
    public List<TripDtos.PaymentView> payments(Long userId, LocalDate from, LocalDate to) {
        if (to.isBefore(from)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "'to' is before 'from'");
        }
        return views(payments.findByOwnerIdAndReceivedOnBetween(userId, from, to));
    }

    /** Payments for rides taken between two dates (by the ride's date, not when the money came): Ride history. */
    @Transactional(readOnly = true)
    public List<TripDtos.PaymentView> ridePayments(Long userId, LocalDate from, LocalDate to) {
        if (to.isBefore(from)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "'to' is before 'from'");
        }
        List<Long> tripIds = trips.findByOwnerIdAndDateBetween(userId, from, to).stream().map(Trip::getId).toList();
        return tripIds.isEmpty() ? List.of() : views(payments.findByTripIdIn(tripIds));
    }

    private List<TripDtos.PaymentView> views(List<Payment> list) {
        Map<Long, Trip> tripById = new java.util.HashMap<>();
        trips.findAllById(list.stream().map(Payment::getTripId).distinct().toList())
                .forEach(t -> tripById.put(t.getId(), t));
        Map<Long, String> names = new java.util.HashMap<>();
        riders.findAllById(list.stream().map(Payment::getRiderId).distinct().toList())
                .forEach(r -> names.put(r.getId(), r.getName()));
        return list.stream()
                .filter(p -> tripById.containsKey(p.getTripId()))
                .sorted(Comparator.comparing(Payment::getReceivedOn).thenComparing(Payment::getCreatedAt)
                        .thenComparing(Payment::getId).reversed())
                .map(p -> {
                    Trip t = tripById.get(p.getTripId());
                    return new TripDtos.PaymentView(p.getId(), p.getBatch(), p.getReceivedOn(), p.getAmount(),
                            t.getId(), t.getDate(), t.getSlot(), names.getOrDefault(p.getRiderId(), "?"));
                }).toList();
    }

    /** Rides marked paid with no amount recorded (paid before amounts existed), oldest first. */
    @Transactional(readOnly = true)
    public List<TripDtos.UnrecordedView> unrecorded(Long userId) {
        List<Trip> paidTrips = trips.findByOwnerId(userId).stream().filter(t -> !t.getPaidRiderIds().isEmpty()).toList();
        java.util.Set<String> recorded = new java.util.HashSet<>();
        payments.findByTripIdIn(paidTrips.stream().map(Trip::getId).toList())
                .forEach(p -> recorded.add(p.getTripId() + ":" + p.getRiderId()));
        return paidTrips.stream()
                .sorted(Comparator.comparing(Trip::getDate).thenComparing(Trip::getSlot))
                .flatMap(t -> t.getRiders().stream()
                        .filter(r -> t.isPaid(r) && !recorded.contains(t.getId() + ":" + r.getId()))
                        .map(r -> new TripDtos.UnrecordedView(t.getId(), t.getDate(), t.getSlot(), r.getName())))
                .toList();
    }

    private Rider riderOn(Trip trip, String name) {
        String key = Rider.keyOf(name);
        return trip.getRiders().stream()
                .filter(r -> r.getNameKey().equals(key))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        name.trim() + " isn't on this trip"));
    }

    @Transactional
    public void delete(Long userId, Long id, boolean admin) {
        Trip trip = find(userId, id);
        requireOpen(admin, trip.getDate(), trip.getSlot());
        int paid = trip.getPaidRiderIds().size();
        if (admin) {
            // An admin may delete a paid ride: its payments go with it.
            payments.findByTripIdIn(List.of(trip.getId())).forEach(payments::delete);
        } else if (paid > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Can't delete this ride: "
                    + paid + (paid == 1 ? " rider has" : " riders have") + " paid for it.");
        }
        trips.delete(trip);
    }

    /** Another user's trip is reported as not found. */
    private Trip find(Long userId, Long id) {
        return trips.findByIdAndOwnerId(id, userId).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Trip not found"));
    }

    private AppUser owner(Long userId) {
        return users.findById(userId).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please log in again"));
    }

    private ResponseStatusException duplicate(TripRequest req) {
        String slot = req.slot() == TripSlot.MORNING ? "morning" : "evening";
        return new ResponseStatusException(HttpStatus.CONFLICT,
                (req.slot() == TripSlot.MORNING ? "A " : "An ") + slot + " trip already exists on " + req.date());
    }

    /**
     * Turns the people on a trip into Rider rows: reuses existing people (matched by name,
     * ignoring case), drops duplicates, and saves a phone number when one is given.
     * A trip needs at least one person: a named rider or a Quick Ride rider.
     */
    private List<Rider> resolveRiders(AppUser owner, TripRequest req) {
        Map<String, RiderInput> unique = new LinkedHashMap<>();
        for (RiderInput in : req.ridersOrEmpty()) {
            if (in == null || in.name() == null) continue;
            String clean = in.name().trim().replaceAll("\\s+", " ");
            if (clean.isEmpty()) continue;
            String phone = Phones.normalize(in.phone(), clean);
            unique.merge(Rider.keyOf(clean), new RiderInput(clean, phone, in.save()),
                    (first, dup) -> first.phone() != null ? first : new RiderInput(first.name(), dup.phone(), first.save()));
        }
        if (unique.isEmpty() && req.quickRideOrZero() == 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Add at least one person");
        }
        return unique.entrySet().stream().map(e -> {
            RiderInput in = e.getValue();
            boolean save = !Boolean.FALSE.equals(in.save());
            Rider rider = riders.findByOwnerIdAndNameKey(owner.getId(), e.getKey()).orElseGet(() -> {
                Rider created = new Rider(owner, in.name());
                created.setHidden(!save); // added to this trip only, not to the People list
                return riders.save(created);
            });
            if (save && Boolean.TRUE.equals(in.save())) rider.setHidden(false);
            if (in.phone() != null) rider.setPhone(in.phone());
            return rider;
        }).toList();
    }
}
