package com.ridetracker.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

/** A user's UPI QR picture, sent to people with "Send QR". One per user. */
@Entity
@Table(name = "user_qr")
public class UserQr {

    @Id
    @Column(name = "user_id")
    private Long userId;

    @Column(name = "content_type", nullable = false, length = 40)
    private String contentType;

    @Column(nullable = false, length = AccountQrController.MAX_BYTES)
    private byte[] image;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    protected UserQr() {}

    public UserQr(Long userId) {
        this.userId = userId;
    }

    public void set(String contentType, byte[] image) {
        this.contentType = contentType;
        this.image = image;
        this.updatedAt = Instant.now();
    }

    public Long getUserId() { return userId; }
    public String getContentType() { return contentType; }
    public byte[] getImage() { return image; }
    public Instant getUpdatedAt() { return updatedAt; }
}
