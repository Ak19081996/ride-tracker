package com.ridetracker.rider;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.UniqueConstraint;
import com.ridetracker.user.AppUser;
import jakarta.persistence.Table;

/**
 * A person the user has saved or who has joined one of their rides. Each user has their own list.
 * Hidden people were removed from the People list but are kept because past trips still name them.
 */
@Entity
@Table(name = "person", uniqueConstraints = @UniqueConstraint(columnNames = {"owner_id", "name_key"}))
public class Rider {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 80)
    private String name;

    /** Lower-cased name, unique per user, so "arun" and "Arun" are the same person. */
    @Column(name = "name_key", nullable = false, length = 80)
    private String nameKey;

    /** Optional contact number, e.g. "+91 98470 12345". */
    @Column(length = 20)
    private String phone;

    /** Removed from the People list (kept only for past trips), or added to a trip without saving. */
    @org.hibernate.annotations.ColumnDefault("false")
    @Column(nullable = false)
    private boolean hidden;

    @ManyToOne(optional = false)
    @JoinColumn(name = "owner_id", nullable = false)
    private AppUser owner;

    protected Rider() {}

    public Rider(AppUser owner, String name) {
        this.owner = owner;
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
    public void setName(String name) {
        this.name = name;
        this.nameKey = keyOf(name);
    }
    public boolean isHidden() { return hidden; }
    public void setHidden(boolean hidden) { this.hidden = hidden; }
}
