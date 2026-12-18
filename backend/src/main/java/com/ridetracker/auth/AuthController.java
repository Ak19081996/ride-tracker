package com.ridetracker.auth;

import com.ridetracker.config.AppProperties;
import com.ridetracker.rider.Phones;
import com.ridetracker.user.AppUser;
import com.ridetracker.user.Role;
import com.ridetracker.user.AppUserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    /*
     * No minimum length for usernames or passwords. The maximums only protect the server
     * from absurdly large requests: 255 characters for a username, 1000 for a password.
     */
    public record LoginRequest(
            @NotBlank @Size(max = 255) String username,
            @NotEmpty @Size(max = 1000) String password) {}

    public record RegisterRequest(
            @NotBlank(message = "enter your mobile number") String mobile,
            @NotBlank(message = "choose a username") @Size(max = 255) String username,
            @NotEmpty(message = "choose a password") @Size(max = 1000) String password,
            @NotEmpty(message = "confirm your password") @Size(max = 1000) String confirmPassword) {}

    public record LoginResponse(String token, String username, Instant expiresAt, Role role) {}

    /** Who is logged in, and whether they are an admin. */
    public record MeResponse(String username, String mobile, Role role) {}

    private final AppProperties props;
    private final JwtEncoder jwtEncoder;
    private final PasswordEncoder passwordEncoder;
    private final AppUserRepository users;
    /** Compared against when the username doesn't exist, so a wrong username takes as long as a wrong password. */
    private final String dummyHash;

    public AuthController(AppProperties props, JwtEncoder jwtEncoder, PasswordEncoder passwordEncoder,
                          AppUserRepository users) {
        this.props = props;
        this.jwtEncoder = jwtEncoder;
        this.passwordEncoder = passwordEncoder;
        this.users = users;
        this.dummyHash = passwordEncoder.encode("not-a-real-password");
    }

    @PostMapping("/login")
    @Transactional(readOnly = true)
    public LoginResponse login(@Valid @RequestBody LoginRequest req) {
        AppUser user = users.findByUsernameKey(AppUser.keyOf(req.username())).orElse(null);
        boolean ok = passwordEncoder.matches(req.password(), user != null ? user.getPasswordHash() : dummyHash);
        if (user == null || !ok) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Wrong username or password");
        }
        return tokenFor(user);
    }

    @org.springframework.web.bind.annotation.GetMapping("/me")
    @Transactional(readOnly = true)
    public MeResponse me(@org.springframework.security.core.annotation.AuthenticationPrincipal
                         org.springframework.security.oauth2.jwt.Jwt jwt) {
        AppUser user = users.findById(com.ridetracker.user.CurrentUser.id(jwt)).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please log in again"));
        return new MeResponse(user.getUsername(), user.getMobile(), user.getRole());
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public LoginResponse register(@Valid @RequestBody RegisterRequest req) {
        String username = req.username().trim();
        if (!req.password().equals(req.confirmPassword())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Passwords don't match");
        }
        String mobile = Phones.normalizeMobile(req.mobile());
        if (users.existsByUsernameKey(AppUser.keyOf(username))) {
            throw taken();
        }
        try {
            AppUser user = users.saveAndFlush(new AppUser(username, mobile, passwordEncoder.encode(req.password())));
            return tokenFor(user);
        } catch (DataIntegrityViolationException e) {
            throw taken(); // someone took the name at the same moment
        }
    }

    private static ResponseStatusException taken() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "That username is taken. Try another one.");
    }

    private LoginResponse tokenFor(AppUser user) {
        Instant now = Instant.now();
        Instant expires = now.plus(props.tokenDays(), ChronoUnit.DAYS);
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer("ride-tracker")
                .subject(String.valueOf(user.getId()))
                .claim("username", user.getUsername())
                .issuedAt(now)
                .expiresAt(expires)
                .build();
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        String token = jwtEncoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
        return new LoginResponse(token, user.getUsername(), expires, user.getRole());
    }
}
