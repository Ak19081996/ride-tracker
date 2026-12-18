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
 * Keeps the account set by APP_USERNAME / APP_PASSWORD working: on startup it is created
 * if missing, and its password is updated to match the setting.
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
                    if (!encoder.matches(password, u.getPasswordHash())) {
                        u.setPasswordHash(encoder.encode(password));
                        log.info("Updated the password of account '{}' from APP_PASSWORD", username);
                    }
                },
                () -> {
                    users.save(new AppUser(username, null, encoder.encode(password)));
                    log.info("Created account '{}' from APP_USERNAME", username);
                });
    }
}
