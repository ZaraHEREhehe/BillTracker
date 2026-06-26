-- Migration 005: Role-based access control
-- Adds role + region_id + must_change_password to admin_user
-- Creates access_request table for pending sign-up requests
-- Run once against the billtracker database.

-- 1. Add role column (default SUPER_ADMIN keeps existing accounts working)
ALTER TABLE admin_user
    ADD COLUMN role ENUM('SUPER_ADMIN','ADMIN','REGIONAL_USER')
        NOT NULL DEFAULT 'SUPER_ADMIN'
        AFTER password_hash;

-- 2. Add region_id FK (nullable — only set for REGIONAL_USER)
ALTER TABLE admin_user
    ADD COLUMN region_id INT NULL
        AFTER role,
    ADD CONSTRAINT fk_admin_user_region
        FOREIGN KEY (region_id) REFERENCES region(region_id);

-- 3. Add must_change_password flag
ALTER TABLE admin_user
    ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0
        AFTER region_id;

-- 4. Index for region lookups
CREATE INDEX ix_admin_user_region ON admin_user(region_id);

-- 5. Access request table
CREATE TABLE access_request (
    request_id          INT            NOT NULL AUTO_INCREMENT PRIMARY KEY,
    full_name           VARCHAR(128)   NOT NULL,
    email               VARCHAR(180)   NOT NULL,
    requested_role      ENUM('SUPER_ADMIN','ADMIN','REGIONAL_USER') NOT NULL,
    requested_region_id INT            NULL,
    status              ENUM('PENDING','APPROVED','REJECTED')
                            NOT NULL DEFAULT 'PENDING',
    approved_user_id    INT            NULL,
    reviewed_by         INT            NULL,
    notes               VARCHAR(500)   NULL,
    created_at          DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at         DATETIME       NULL,

    CONSTRAINT fk_ar_region    FOREIGN KEY (requested_region_id) REFERENCES region(region_id),
    CONSTRAINT fk_ar_approved  FOREIGN KEY (approved_user_id)    REFERENCES admin_user(user_id),
    CONSTRAINT fk_ar_reviewer  FOREIGN KEY (reviewed_by)         REFERENCES admin_user(user_id),

    INDEX ix_access_request_status  (status),
    INDEX ix_access_request_created (created_at)
);
