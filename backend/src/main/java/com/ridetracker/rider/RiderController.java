package com.ridetracker.rider;

import com.ridetracker.user.CurrentUser;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/riders")
public class RiderController {

    public record RiderDto(Long id, String name, String phone) {}

    private final RiderRepository riders;

    public RiderController(RiderRepository riders) {
        this.riders = riders;
    }

    /** The logged-in user's past riders, used for name suggestions in the Add Trip form. */
    @GetMapping
    public List<RiderDto> list(@AuthenticationPrincipal Jwt jwt) {
        return riders.findAllByOwnerIdOrderByNameKeyAsc(CurrentUser.id(jwt)).stream()
                .map(r -> new RiderDto(r.getId(), r.getName(), r.getPhone()))
                .toList();
    }
}
