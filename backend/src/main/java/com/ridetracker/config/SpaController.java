package com.ridetracker.config;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * When the Angular app is bundled into this server, opening a page such as /login directly
 * (or refreshing it) must return the Angular index.html rather than a 404.
 */
@Controller
public class SpaController {
    @GetMapping({"/login", "/{path:^(?!api$)[^.]*}"})
    public String forward() {
        return "forward:/index.html";
    }
}
