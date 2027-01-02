package com.ridetracker.request;

import com.ridetracker.request.SeatRequest.Status;
import com.ridetracker.rider.Phones;
import com.ridetracker.rider.Rider;
import com.ridetracker.rider.RiderRepository;
import com.ridetracker.trip.SlotRules;
import com.ridetracker.trip.Trip;
import com.ridetracker.trip.TripDtos.RiderInput;
import com.ridetracker.trip.TripDtos.TripRequest;
import com.ridetracker.trip.TripRepository;
import com.ridetracker.trip.TripService;
import com.ridetracker.trip.TripSlot;
import com.ridetracker.user.AppUser;
import com.ridetracker.user.AppUserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Seat requests: riders ask for a seat through the driver's link (no account), and the driver
 * adds them to the ride or declines. Adding goes through TripService, so every normal ride rule
 * (time limits, one ride per morning/evening) still applies.
 */
@Service
public class SeatRequestService {

    /** Most rides one request can ask for, and most requests that may wait for one driver. */
    static final int MAX_RIDES_PER_SEND = 6;
    static final int MAX_WAITING = 40;

    // ---------- What goes in and out ----------

    public record RideOption(LocalDate date, TripSlot slot, String state, int seatsLeft) {}

    /** One of the rider's own requests. contact is the driver's number, only once confirmed. */
    public record MyRequest(Long id, LocalDate date, TripSlot slot, String status, String pickup, String contact) {}

    /** shared: the ride(s) from the link; rides: other planned rides that are still open. */
    public record PublicInfo(String driver, List<RideOption> shared, List<RideOption> rides, List<MyRequest> mine) {}

    public record SubmitRide(@NotNull LocalDate date, @NotNull TripSlot slot) {}

    public record SubmitRequest(
            @NotBlank(message = "Enter your name") @Size(max = 60, message = "That name is too long") String name,
            @NotBlank(message = "Enter your WhatsApp number") @Size(max = 25) String phone,
            @Size(max = 80, message = "Keep the pickup spot short") String pickup,
            @NotBlank @Size(max = 64) String clientId,
            @NotNull @Size(min = 1, max = MAX_RIDES_PER_SEND, message = "Pick the rides you need")
            List<@Valid @NotNull SubmitRide> rides,
            /** Hidden field people never fill in; bots do. */
            String website) {}

    /** SENT, UPDATED, ALREADY_ON, ALREADY_CONFIRMED, FULL, CLOSED or NOT_OPEN. */
    public record SubmitResult(LocalDate date, TripSlot slot, String outcome) {}

    public record OwnerRequest(Long id, String name, String phone, LocalDate date, TripSlot slot, String pickup,
                               String status, Instant createdAt, int seatsLeft, int seats,
                               /** Saved person this matches (by number, then name), or null. */
                               String person,
                               /** A saved person has the same name but a different number. */
                               boolean sameNameOtherNumber) {}

    public record AcceptResult(OwnerRequest request, String driverMobile, String driverName) {}

    public record LinkView(String token, boolean enabled, int daysAhead, int seats) {}

    public record LinkUpdate(Boolean enabled, @Min(1) @Max(14) Integer daysAhead, @Min(1) @Max(8) Integer seats) {}

    private final RequestLinkRepository links;
    private final SeatRequestRepository requests;
    private final TripRepository trips;
    private final TripService tripService;
    private final RiderRepository riders;
    private final AppUserRepository users;
    private final SlotRules rules;
    private final SharedRideRepository sharedRides;

    public SeatRequestService(RequestLinkRepository links, SeatRequestRepository requests, TripRepository trips,
                              TripService tripService, RiderRepository riders, AppUserRepository users, SlotRules rules,
                              SharedRideRepository sharedRides) {
        this.sharedRides = sharedRides;
        this.links = links;
        this.requests = requests;
        this.trips = trips;
        this.tripService = tripService;
        this.riders = riders;
        this.users = users;
        this.rules = rules;
    }

    // ---------- The driver's link ----------

    @Transactional
    public LinkView link(Long ownerId) {
        return view(linkOf(ownerId));
    }

    @Transactional
    public LinkView updateLink(Long ownerId, LinkUpdate u) {
        RequestLink l = linkOf(ownerId);
        if (u.enabled() != null) l.setEnabled(u.enabled());
        if (u.daysAhead() != null) l.setDaysAhead(u.daysAhead());
        if (u.seats() != null) l.setSeats(u.seats());
        return view(l);
    }

    /** A new code: the old link stops working at once. */
    @Transactional
    public LinkView rotate(Long ownerId) {
        RequestLink l = linkOf(ownerId);
        l.rotate();
        return view(links.saveAndFlush(l));
    }

    private RequestLink linkOf(Long ownerId) {
        return links.findById(ownerId).orElseGet(() -> links.saveAndFlush(new RequestLink(ownerId)));
    }

    private static LinkView view(RequestLink l) {
        return new LinkView(l.getToken(), l.isEnabled(), l.getDaysAhead(), l.getSeats());
    }

    // ---------- The rider's page (no account) ----------

    /** How far ahead riders can see and ask for planned rides: today and the next 13 days. */
    static final int HORIZON_DAYS = 14;

    /**
     * The rider's page. {@code day} and {@code rides} come from a Share seats link ("m", "e" or "b"):
     * that ride is shown first. Riders can ask only for planned rides: ones on the driver's calendar,
     * or shared with the request link.
     */
    @Transactional(readOnly = true)
    public PublicInfo info(String token, String clientId, LocalDate day, String rides) {
        RequestLink link = activeLink(token);
        Long ownerId = link.getOwnerId();
        AppUser owner = owner(ownerId);
        LocalDate today = rules.today();
        Set<String> planned = planned(ownerId, today);
        List<RideOption> shared = new ArrayList<>();
        Set<String> sharedKeys = new LinkedHashSet<>();
        if (day != null) {
            for (TripSlot s : slotsOf(rides)) {
                sharedKeys.add(day + s.name());
                if (day.isBefore(today) || !rules.isOpen(day, s)) shared.add(new RideOption(day, s, "CLOSED", 0));
                else if (!planned.contains(day + s.name())) shared.add(new RideOption(day, s, "NOT_PLANNED", 0));
                else shared.add(option(link, day, s));
            }
        }
        List<RideOption> others = new ArrayList<>();
        for (int i = 0; i < HORIZON_DAYS; i++) {
            LocalDate d = today.plusDays(i);
            for (TripSlot s : TripSlot.values()) {
                String key = d + s.name();
                if (sharedKeys.contains(key) || !planned.contains(key) || !rules.isOpen(d, s)) continue;
                others.add(option(link, d, s));
            }
        }
        List<MyRequest> mine = List.of();
        if (clientId != null && !clientId.isBlank() && clientId.length() <= 64) {
            mine = requests.findByOwnerIdAndClientIdAndDateGreaterThanEqual(link.getOwnerId(), clientId, today.minusDays(3))
                    .stream()
                    .sorted(Comparator.comparing(SeatRequest::getDate).thenComparing(SeatRequest::getSlot))
                    .map(r -> {
                        String status = statusOf(r);
                        boolean showContact = "ACCEPTED".equals(status) && !r.getDate().isBefore(today);
                        return new MyRequest(r.getId(), r.getDate(), r.getSlot(), status, r.getPickup(),
                                showContact ? owner.getMobile() : null);
                    }).toList();
        }
        return new PublicInfo(owner.getUsername(), shared, others, mine);
    }

    private RideOption option(RequestLink link, LocalDate d, TripSlot s) {
        int left = seatsLeft(link, trip(link.getOwnerId(), d, s).orElse(null));
        return new RideOption(d, s, left > 0 ? "OPEN" : "FULL", left);
    }

    /** "m" morning, "e" evening, anything else both. */
    private static List<TripSlot> slotsOf(String rides) {
        if ("m".equals(rides)) return List.of(TripSlot.MORNING);
        if ("e".equals(rides)) return List.of(TripSlot.EVENING);
        return List.of(TripSlot.MORNING, TripSlot.EVENING);
    }

    /** Rides from today within the horizon that are on the calendar or were shared: "2027-01-03MORNING". */
    private Set<String> planned(Long ownerId, LocalDate today) {
        LocalDate last = today.plusDays(HORIZON_DAYS - 1L);
        Set<String> out = new java.util.HashSet<>();
        trips.findByOwnerIdAndDateBetween(ownerId, today, last).forEach(t -> out.add(t.getDate() + t.getSlot().name()));
        sharedRides.findByOwnerIdAndDateBetween(ownerId, today, last).forEach(r -> out.add(r.getDate() + r.getSlot().name()));
        return out;
    }

    /** Share seats with the request link: these rides can now be asked for. Today or later, within the horizon. */
    @Transactional
    public void share(Long ownerId, LocalDate date, List<TripSlot> slots) {
        LocalDate today = rules.today();
        if (date.isBefore(today) || date.isAfter(today.plusDays(HORIZON_DAYS - 1L))) {
            throw bad("Only rides from today to " + HORIZON_DAYS + " days ahead can be shared for requests");
        }
        for (TripSlot s : new LinkedHashSet<>(slots)) {
            if (!sharedRides.existsByOwnerIdAndDateAndSlot(ownerId, date, s)) {
                try {
                    sharedRides.saveAndFlush(new SharedRide(ownerId, date, s));
                } catch (org.springframework.dao.DataIntegrityViolationException raced) {
                    // shared twice at the same moment: already saved
                }
            }
        }
    }

    @Transactional
    public List<SubmitResult> submit(String token, SubmitRequest req) {
        RequestLink link = activeLink(token);
        String name = req.name().trim().replaceAll("\\s+", " ");
        if (name.isEmpty()) throw bad("Enter your name");
        String phone = Phones.normalize(req.phone(), "you");
        if (phone == null) throw bad("Enter your WhatsApp number");
        String pickup = req.pickup() == null || req.pickup().isBlank() ? null : req.pickup().trim().replaceAll("\\s+", " ");
        // Bots fill in the hidden field: pretend it worked and save nothing.
        if (req.website() != null && !req.website().isBlank()) {
            return req.rides().stream().map(r -> new SubmitResult(r.date(), r.slot(), "SENT")).toList();
        }
        Long ownerId = link.getOwnerId();
        long waiting = requests.findByOwnerIdAndStatus(ownerId, Status.PENDING).stream()
                .filter(r -> rules.isOpen(r.getDate(), r.getSlot())).count();
        LocalDate today = rules.today();
        LocalDate last = today.plusDays(HORIZON_DAYS - 1L);
        Set<String> planned = planned(ownerId, today);
        Set<String> seen = new LinkedHashSet<>();
        List<SubmitResult> out = new ArrayList<>();
        for (SubmitRide ride : req.rides()) {
            if (!seen.add(ride.date() + ride.slot().name())) continue;
            out.add(new SubmitResult(ride.date(), ride.slot(),
                    submitOne(link, ride, name, phone, pickup, req.clientId().trim(), today, last, waiting, planned)));
            if ("SENT".equals(out.get(out.size() - 1).outcome())) waiting++;
        }
        return out;
    }

    private String submitOne(RequestLink link, SubmitRide ride, String name, String phone, String pickup,
                             String clientId, LocalDate today, LocalDate last, long waiting, Set<String> planned) {
        if (ride.date().isBefore(today) || ride.date().isAfter(last)) return "NOT_OPEN";
        if (!rules.isOpen(ride.date(), ride.slot())) return "CLOSED";
        if (!planned.contains(ride.date() + ride.slot().name())) return "NOT_OPEN";
        Long ownerId = link.getOwnerId();
        Optional<Trip> trip = trip(ownerId, ride.date(), ride.slot());
        if (trip.isPresent() && onTrip(trip.get(), name, phone)) return "ALREADY_ON";
        Optional<SeatRequest> existing = requests.findByOwnerIdAndDateAndSlotAndStatusIn(ownerId, ride.date(), ride.slot(),
                        List.of(Status.PENDING, Status.ACCEPTED)).stream()
                .filter(r -> samePhone(r.getPhone(), phone)).findFirst();
        if (existing.isPresent()) {
            if (existing.get().getStatus() == Status.ACCEPTED) return "ALREADY_CONFIRMED";
            existing.get().update(clientId, name, pickup);
            return "UPDATED";
        }
        if (seatsLeft(link, trip.orElse(null)) <= 0) return "FULL";
        if (waiting >= MAX_WAITING) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "The driver has a lot of requests waiting. Please try again later.");
        }
        requests.save(new SeatRequest(ownerId, clientId, name, phone, ride.date(), ride.slot(), pickup));
        return "SENT";
    }

    @Transactional
    public void cancel(String token, Long id, String clientId) {
        RequestLink link = activeLink(token);
        SeatRequest r = requests.findById(id)
                .filter(x -> x.getOwnerId().equals(link.getOwnerId()) && x.getClientId().equals(clientId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Request not found"));
        if (r.getStatus() != Status.PENDING) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, r.getStatus() == Status.ACCEPTED
                    ? "The driver has already confirmed this ride. Contact them to cancel."
                    : "This request is already closed.");
        }
        r.decide(Status.CANCELLED);
    }

    // ---------- The driver's list ----------

    /** Waiting requests (soonest ride first), then ones answered in the last 3 days. */
    @Transactional(readOnly = true)
    public List<OwnerRequest> list(Long ownerId) {
        RequestLink link = links.findById(ownerId).orElse(null);
        if (link == null) return List.of();
        Instant since = Instant.now().minus(3, ChronoUnit.DAYS);
        List<Rider> people = riders.findByOwnerId(ownerId);
        return requests.findByOwnerIdAndStatusOrOwnerIdAndDecidedAtAfter(ownerId, Status.PENDING, ownerId, since).stream()
                .map(r -> ownerView(link, r, people))
                .sorted(Comparator.comparing((OwnerRequest o) -> !"PENDING".equals(o.status()))
                        .thenComparing(o -> "PENDING".equals(o.status()) ? o.date() : LocalDate.MAX)
                        .thenComparing(o -> "PENDING".equals(o.status()) ? o.slot() : TripSlot.MORNING)
                        .thenComparing(OwnerRequest::createdAt))
                .toList();
    }

    /** Requests still waiting for a ride that can still be joined. */
    @Transactional(readOnly = true)
    public long waitingCount(Long ownerId) {
        return requests.findByOwnerIdAndStatus(ownerId, Status.PENDING).stream()
                .filter(r -> rules.isOpen(r.getDate(), r.getSlot())).count();
    }

    /**
     * Adds the rider to the ride (creating the ride if needed) and to People. A full ride needs force.
     * A saved person with the same number is reused, and a saved number is never overwritten.
     */
    @Transactional
    public AcceptResult accept(Long ownerId, Long id, boolean force, boolean samePerson) {
        SeatRequest r = ownRequest(ownerId, id);
        if (r.getStatus() != Status.PENDING) throw alreadyAnswered(r);
        if (!rules.isOpen(r.getDate(), r.getSlot())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, rules.closedMessage(r.getDate(), r.getSlot()));
        }
        RequestLink link = linkOf(ownerId);
        List<Rider> people = riders.findByOwnerId(ownerId);
        Rider byPhone = people.stream().filter(p -> samePhone(p.getPhone(), r.getPhone())).findFirst().orElse(null);
        Rider byName = people.stream().filter(p -> p.getNameKey().equals(Rider.keyOf(r.getName()))).findFirst().orElse(null);
        String useName;
        String usePhone;
        if (byPhone != null) {                       // the same number: that person, as saved
            useName = byPhone.getName();
            usePhone = null;
        } else if (byName == null) {                 // someone new
            useName = r.getName();
            usePhone = r.getPhone();
        } else if (byName.getPhone() == null || samePerson) { // the saved person; a saved number is kept
            useName = byName.getName();
            usePhone = byName.getPhone() == null ? r.getPhone() : null;
        } else {                                     // another person with the same name
            useName = distinctName(people, r.getName(), r.getPhone());
            usePhone = r.getPhone();
        }
        Optional<Trip> trip = trip(ownerId, r.getDate(), r.getSlot());
        boolean already = trip.isPresent() && onTrip(trip.get(), useName, r.getPhone());
        if (!already) {
            if (!force && seatsLeft(link, trip.orElse(null)) <= 0) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "This ride is full (" + link.getSeats() + " seats). Tap again to add them anyway.");
            }
            RiderInput newRider = new RiderInput(useName, usePhone, true);
            if (trip.isPresent()) {
                Trip t = trip.get();
                List<RiderInput> list = new ArrayList<>(t.getRiders().stream()
                        .map(x -> new RiderInput(x.getName(), null, null)).toList());
                list.add(newRider);
                tripService.update(ownerId, t.getId(), new TripRequest(t.getDate(), t.getSlot(), list, t.getQuickRide()), false);
            } else {
                tripService.create(ownerId, new TripRequest(r.getDate(), r.getSlot(), List.of(newRider), 0), false);
            }
        }
        r.decide(Status.ACCEPTED);
        AppUser owner = owner(ownerId);
        return new AcceptResult(ownerView(link, r, riders.findByOwnerId(ownerId)), owner.getMobile(), owner.getUsername());
    }

    @Transactional
    public OwnerRequest decline(Long ownerId, Long id) {
        SeatRequest r = ownRequest(ownerId, id);
        if (r.getStatus() != Status.PENDING) throw alreadyAnswered(r);
        r.decide(Status.DECLINED);
        return ownerView(linkOf(ownerId), r, riders.findByOwnerId(ownerId));
    }

    // ---------- Helpers ----------

    private OwnerRequest ownerView(RequestLink link, SeatRequest r, List<Rider> all) {
        List<Rider> people = all.stream().filter(p -> !p.isHidden()).toList();
        Rider byPhone = people.stream().filter(p -> samePhone(p.getPhone(), r.getPhone())).findFirst().orElse(null);
        Rider byName = people.stream().filter(p -> p.getNameKey().equals(Rider.keyOf(r.getName()))).findFirst().orElse(null);
        boolean otherNumber = byPhone == null && byName != null && byName.getPhone() != null;
        // A same-name person with another number isn't a match: the driver chooses when adding.
        Rider m = byPhone != null ? byPhone : otherNumber ? null : byName;
        int left = seatsLeft(link, trip(r.getOwnerId(), r.getDate(), r.getSlot()).orElse(null));
        return new OwnerRequest(r.getId(), r.getName(), r.getPhone(), r.getDate(), r.getSlot(), r.getPickup(),
                statusOf(r), r.getCreatedAt(), left, link.getSeats(), m == null ? null : m.getName(), otherNumber);
    }

    /** "Athira" is taken by someone with another number: "Athira (1111)", with the new number's last digits. */
    private static String distinctName(List<Rider> people, String name, String phone) {
        String digits = phone.replaceAll("\\D", "");
        String base = name + " (" + digits.substring(Math.max(0, digits.length() - 4)) + ")";
        String candidate = base;
        for (int i = 2; taken(people, candidate); i++) candidate = base + " " + i;
        return candidate.length() > 80 ? candidate.substring(0, 80) : candidate;
    }

    private static boolean taken(List<Rider> people, String name) {
        String key = Rider.keyOf(name);
        return people.stream().anyMatch(p -> p.getNameKey().equals(key));
    }

    /** EXPIRED: still waiting, but the ride can't be joined any more. */
    private String statusOf(SeatRequest r) {
        if (r.getStatus() == Status.PENDING && !rules.isOpen(r.getDate(), r.getSlot())) return "EXPIRED";
        return r.getStatus().name();
    }

    /** Same number; or, for someone on the ride with no saved number, the same name. */
    private static boolean onTrip(Trip t, String name, String phone) {
        String key = Rider.keyOf(name);
        return t.getRiders().stream().anyMatch(x -> samePhone(x.getPhone(), phone)
                || (x.getPhone() == null && x.getNameKey().equals(key)));
    }

    /** Same number, with or without +91 / a leading 0: compares the last 10 digits. */
    static boolean samePhone(String a, String b) {
        if (a == null || b == null) return false;
        String da = a.replaceAll("\\D", ""), db = b.replaceAll("\\D", "");
        if (da.length() < 7 || db.length() < 7) return false;
        return da.substring(Math.max(0, da.length() - 10)).equals(db.substring(Math.max(0, db.length() - 10)));
    }

    private int seatsLeft(RequestLink link, Trip t) {
        int taken = t == null ? 0 : t.getRiders().size() + t.getQuickRide();
        return Math.max(0, link.getSeats() - taken);
    }

    private Optional<Trip> trip(Long ownerId, LocalDate d, TripSlot s) {
        return trips.findByOwnerIdAndDateAndSlot(ownerId, d, s);
    }

    private RequestLink activeLink(String token) {
        return links.findByToken(token == null ? "" : token).filter(RequestLink::isEnabled)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "This link isn't working any more. Ask the driver for a new one."));
    }

    private SeatRequest ownRequest(Long ownerId, Long id) {
        return requests.findById(id).filter(r -> r.getOwnerId().equals(ownerId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Request not found"));
    }

    private ResponseStatusException alreadyAnswered(SeatRequest r) {
        String what = switch (r.getStatus()) {
            case ACCEPTED -> "already added to the ride";
            case DECLINED -> "already declined";
            case CANCELLED -> "cancelled by the rider";
            default -> "already answered";
        };
        return new ResponseStatusException(HttpStatus.CONFLICT, r.getName() + "'s request was " + what + ".");
    }

    private AppUser owner(Long id) {
        return users.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Driver not found"));
    }

    private static ResponseStatusException bad(String msg) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, msg);
    }
}
