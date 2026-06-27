-- Migration 006: Personal notes per admin user
-- Creates admin_note table for the NotesPanel feature.
-- Run once against the billtracker database.

CREATE TABLE admin_note (
    note_id    INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
    admin_id   INT           NOT NULL,
    note_text  VARCHAR(500)  NOT NULL,
    created_at DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_note_admin FOREIGN KEY (admin_id) REFERENCES admin_user(user_id)
        ON DELETE CASCADE,

    INDEX ix_note_admin (admin_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
