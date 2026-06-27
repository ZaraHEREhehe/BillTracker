-- Migration 007: Report run history table + format enum update
-- Creates report_run for the Reports page history feature.
-- XLSX and CSV are the two supported download formats (PDF removed).
-- Run once against the billtracker database.

CREATE TABLE report_run (
    report_id     BIGINT        NOT NULL AUTO_INCREMENT PRIMARY KEY,
    report_type   VARCHAR(60)   NOT NULL,
    params_json   JSON          NULL,
    output_format ENUM('XLSX','CSV') NOT NULL,
    status        ENUM('PENDING','RUNNING','SUCCESS','FAILED')
                      NOT NULL DEFAULT 'PENDING',
    generated_by  INT           NOT NULL,
    started_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at   DATETIME      NULL,

    CONSTRAINT fk_report_run_admin FOREIGN KEY (generated_by)
        REFERENCES admin_user(user_id),

    INDEX ix_report_type      (report_type),
    INDEX ix_report_generated (generated_by, started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
