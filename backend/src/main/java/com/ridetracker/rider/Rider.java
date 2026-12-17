package com.ridetracker.rider;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** A person who has joined at least one ride. Kept separate so payments can link to it later. */
@Entity
@Table(name = "rider")
public class Rider {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 80)
    private String name;

    /** Lower-cased name, unique, so "arun" and "Arun" are the same person. */
    @Column(name = "name_key", nullable = false, unique = true, length = 80)
    private String nameKey;

    /** Optional contact number, e.g. "+91 98470 12345". */
    @Column(length = 20)
    private String phone;

    protected Rider() {}

    public Rider(String name) {
        this.name = name;
        this.nameKey = keyOf(name);
    }

    public static String keyOf(String name) {
        return name.trim().replaceAll("\\s+", " ").toLowerCase();
    }

    public Long getId() { return id; }
    public String getName() { return name; }
    public String getNameKey() { return nameKey; }
    public String getPhone() { return phone; }
    public void setPhone(String phone) { this.phone = phone; }
}
