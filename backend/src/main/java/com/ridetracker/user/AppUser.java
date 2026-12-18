package com.ridetracker.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

/** Someone who can log in. Each user has their own trips and riders. */
@Entity
@Table(name = "app_user")
public class AppUser {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 255)
    private String username;

    /** Lower-cased username, unique, so "Arun" and "arun" are the same account. */
    @Column(name = "username_key", nullable = false, unique = true, length = 255)
    private String usernameKey;

    @Column(length = 20)
    private String mobile;

    @Column(name = "password_hash", nullable = false, length = 100)
    private String passwordHash;

    @jakarta.persistence.Enumerated(jakarta.persistence.EnumType.STRING)
    @org.hibernate.annotations.ColumnDefault("'USER'")
    @Column(nullable = false, length = 10)
    private Role role = Role.USER;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    protected AppUser() {}

    public AppUser(String username, String mobile, String passwordHash) {
        this.username = username;
        this.usernameKey = keyOf(username);
        this.mobile = mobile;
        this.passwordHash = passwordHash;
    }

    public static String keyOf(String username) {
        return username.trim().toLowerCase();
    }

    public Long getId() { return id; }
    public String getUsername() { return username; }
    public String getMobile() { return mobile; }
    public String getPasswordHash() { return passwordHash; }
    public void setPasswordHash(String passwordHash) { this.passwordHash = passwordHash; }
    public Role getRole() { return role; }
    public void setRole(Role role) { this.role = role; }
    public boolean isAdmin() { return role == Role.ADMIN; }
    public java.time.Instant getCreatedAt() { return createdAt; }
}
