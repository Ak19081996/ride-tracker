package com.ridetracker.user;

import com.ridetracker.config.AppProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The ready-made admin account from APP_USERNAME / APP_PASSWORD: created on startup if missing,
 * with the ADMIN role. Its password is set only when it is created, so a password changed on the
 * Admin page is kept across restarts.
 */
@Component
public class UserSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(UserSeeder.class);

    /** The placeholder password in application.yml, used when APP_PASSWORD is not set. */
    static final String DEFAULT_PASSWORD = "changeme";

    private final AppProperties props;
    private final AppUserRepository users;
    private final PasswordEncoder encoder;

    public UserSeeder(AppProperties props, AppUserRepository users, PasswordEncoder encoder) {
        this.props = props;
        this.users = users;
        this.encoder = encoder;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        String username = props.username() == null ? "" : props.username().trim();
        String password = props.password() == null ? "" : props.password();
        if (username.isEmpty() || password.isEmpty()) return;
        if (DEFAULT_PASSWORD.equals(password)) {
            // Never create a well-known login like admin / changeme. Use "Create an account" instead.
            log.warn("APP_PASSWORD is not set, so no starting account was created. Use 'Create an account'.");
            return;
        }
        users.findByUsernameKey(AppUser.keyOf(username)).ifPresentOrElse(
                u -> {
                    if (u.isAdmin()) return;
                    // Promote only if it really is the configured account (someone else may have
                    // registered that name first).
                    if (encoder.matches(password, u.getPasswordHash())) {
                        u.setRole(Role.ADMIN);
                        log.info("Account '{}' is now an admin", username);
                    } else {
                        log.warn("An ordinary account called '{}' already exists, so it was not made an admin."
                                + " Choose another APP_USERNAME.", username);
                    }
                },
                () -> {
                    AppUser admin = new AppUser(username, null, encoder.encode(password));
                    admin.setRole(Role.ADMIN);
                    users.save(admin);
                    log.info("Created admin account '{}' from APP_USERNAME", username);
                });
    }
}
