package com.ridetracker.account;

import com.ridetracker.user.CurrentUser;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.Set;

/**
 * Your UPI QR picture ("My UPI QR" in the account menu). Only you can see it; the app sends it
 * to people with "Send QR". Upload the picture itself as the request body (PNG, JPEG or WebP).
 */
@RestController
@RequestMapping("/api/account/qr")
public class AccountQrController {

    static final int MAX_BYTES = 1_500_000;
    private static final Set<String> TYPES = Set.of("image/png", "image/jpeg", "image/webp");

    private final UserQrRepository qrs;

    public AccountQrController(UserQrRepository qrs) {
        this.qrs = qrs;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public ResponseEntity<byte[]> get(@AuthenticationPrincipal Jwt jwt) {
        UserQr qr = qrs.findById(CurrentUser.id(jwt)).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "No QR saved yet"));
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(qr.getContentType()))
                .cacheControl(CacheControl.noStore())
                .body(qr.getImage());
    }

    @PutMapping(consumes = {"image/png", "image/jpeg", "image/webp"})
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void put(@AuthenticationPrincipal Jwt jwt,
                    @RequestHeader("Content-Type") String contentType,
                    @RequestBody byte[] image) {
        String type = MediaType.parseMediaType(contentType).getType() + "/" + MediaType.parseMediaType(contentType).getSubtype();
        if (!TYPES.contains(type)) {
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Choose a PNG or JPEG picture");
        }
        if (image.length == 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The picture is empty");
        }
        if (image.length > MAX_BYTES) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "That picture is too big. Try a screenshot of the QR.");
        }
        Long userId = CurrentUser.id(jwt);
        UserQr qr = qrs.findById(userId).orElseGet(() -> new UserQr(userId));
        qr.set(type, image);
        qrs.save(qr);
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@AuthenticationPrincipal Jwt jwt) {
        qrs.deleteById(CurrentUser.id(jwt));
    }
}
