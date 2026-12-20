package com.ridetracker.config;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * When the Angular app is bundled into this server, opening a page such as /login or
 * /admin/act-as directly (or refreshing it) must return the Angular index.html rather than a 404.
 * Paths under /api and file names (with a dot, e.g. main.js) are left alone.
 */
@Controller
public class SpaController {
    @GetMapping({"/login", "/{path:^(?!api$)[^.]*}", "/{path:^(?!api$)[^.]*}/{sub:[^.]*}"})
    public String forward() {
        return "forward:/index.html";
    }
}
