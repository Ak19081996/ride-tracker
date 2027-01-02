package com.ridetracker.request;

import com.ridetracker.user.CurrentUser;
import com.ridetracker.request.SeatRequestService.AcceptResult;
import com.ridetracker.request.SeatRequestService.LinkUpdate;
import com.ridetracker.request.SeatRequestService.LinkView;
import com.ridetracker.request.SeatRequestService.OwnerRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import com.ridetracker.trip.TripSlot;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.http.ProblemDetail;

import java.util.List;
import java.util.Map;

/** The driver's side of seat requests: the link and its settings, the list, add and decline. */
@RestController
@RequestMapping("/api/seat-requests")
public class SeatRequestController {

    private final SeatRequestService service;

    public SeatRequestController(SeatRequestService service) {
        this.service = service;
    }

    @GetMapping
    public List<OwnerRequest> list(@AuthenticationPrincipal Jwt jwt) {
        return service.list(CurrentUser.id(jwt));
    }

    @GetMapping("/count")
    public Map<String, Long> count(@AuthenticationPrincipal Jwt jwt) {
        return Map.of("waiting", service.waitingCount(CurrentUser.id(jwt)));
    }

    @PostMapping("/{id}/accept")
    public AcceptResult accept(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id,
                               @RequestParam(defaultValue = "false") boolean force,
                               /** The rider is the saved person with the same name (their saved number is kept). */
                               @RequestParam(defaultValue = "false") boolean same) {
        return service.accept(CurrentUser.id(jwt), id, force, same);
    }

    @PostMapping("/{id}/decline")
    public OwnerRequest decline(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
        return service.decline(CurrentUser.id(jwt), id);
    }

    /** Share seats sent the request link for these rides: riders can now ask for them. */
    public record ShareRequest(@jakarta.validation.constraints.NotNull java.time.LocalDate date,
                               @jakarta.validation.constraints.NotNull
                               @jakarta.validation.constraints.Size(min = 1, max = 2)
                               List<@NotNull TripSlot> slots) {}

    @PostMapping("/shared")
    @org.springframework.web.bind.annotation.ResponseStatus(HttpStatus.NO_CONTENT)
    public void shared(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ShareRequest req) {
        service.share(CurrentUser.id(jwt), req.date(), req.slots());
    }

    @GetMapping("/link")
    public LinkView link(@AuthenticationPrincipal Jwt jwt) {
        return service.link(CurrentUser.id(jwt));
    }

    @PutMapping("/link")
    public LinkView updateLink(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody LinkUpdate update) {
        return service.updateLink(CurrentUser.id(jwt), update);
    }

    @PostMapping("/link/new")
    public LinkView rotate(@AuthenticationPrincipal Jwt jwt) {
        return service.rotate(CurrentUser.id(jwt));
    }

    /** Two taps on the same request at once: the second is told it was already answered. */
    @ExceptionHandler(OptimisticLockingFailureException.class)
    public ProblemDetail raced() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, "This request was just answered. Refresh to see it.");
    }
}
