package com.ridetracker.rider;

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

    /** All past riders, used for name suggestions in the Add Trip form. */
    @GetMapping
    public List<RiderDto> list() {
        return riders.findAllByOrderByNameKeyAsc().stream()
                .map(r -> new RiderDto(r.getId(), r.getName(), r.getPhone()))
                .toList();
    }
}
