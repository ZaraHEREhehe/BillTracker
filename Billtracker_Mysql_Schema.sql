-- =====================================================================
-- Utility Bill Tracking & Monitoring System  (Bank-Grade)
-- MySQL 8.0 / InnoDB / utf8mb4
-- SIMPLE STRUCTURE FIRST. No triggers, no partitioning, no archive
-- tables. Immutability, 6-month rotation, and current-status caching
-- are deferred and added later via ALTER / CREATE TRIGGER / jobs.
-- Foreign keys, unique keys, and indexes ARE kept (they define the
-- structure and relationships).
-- =====================================================================


USE billtracker;

-- ---------------------------------------------------------------------
-- 0. AUTH  (single Admin role; real auth still required)
-- ---------------------------------------------------------------------
CREATE TABLE admin_user (
  user_id        INT AUTO_INCREMENT PRIMARY KEY,
  username       VARCHAR(64)  NOT NULL,
  password_hash  VARCHAR(255) NOT NULL,
  full_name      VARCHAR(128),
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at  DATETIME NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_admin_username (username)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 1. GEOGRAPHY  (Province -> Division -> District -> Tehsil -> City)
-- ---------------------------------------------------------------------
CREATE TABLE province (
  province_id   INT AUTO_INCREMENT PRIMARY KEY,
  province_name VARCHAR(80) NOT NULL,
  UNIQUE KEY uq_province (province_name)
) ENGINE=InnoDB;

CREATE TABLE division (
  division_id   INT AUTO_INCREMENT PRIMARY KEY,
  province_id   INT NOT NULL,
  division_name VARCHAR(80) NOT NULL,
  UNIQUE KEY uq_division (province_id, division_name),
  FOREIGN KEY (province_id) REFERENCES province(province_id)
) ENGINE=InnoDB;

CREATE TABLE district (
  district_id   INT AUTO_INCREMENT PRIMARY KEY,
  division_id   INT NOT NULL,
  district_name VARCHAR(80) NOT NULL,
  UNIQUE KEY uq_district (division_id, district_name),
  FOREIGN KEY (division_id) REFERENCES division(division_id)
) ENGINE=InnoDB;

CREATE TABLE tehsil (
  tehsil_id   INT AUTO_INCREMENT PRIMARY KEY,
  district_id INT NOT NULL,
  tehsil_name VARCHAR(80) NOT NULL,
  UNIQUE KEY uq_tehsil (district_id, tehsil_name),
  FOREIGN KEY (district_id) REFERENCES district(district_id)
) ENGINE=InnoDB;

CREATE TABLE city (
  city_id   INT AUTO_INCREMENT PRIMARY KEY,
  tehsil_id INT NOT NULL,
  city_name VARCHAR(80) NOT NULL,
  UNIQUE KEY uq_city (tehsil_id, city_name),
  FOREIGN KEY (tehsil_id) REFERENCES tehsil(tehsil_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. BANK ORG  (Region -> Area -> Branch)
-- ---------------------------------------------------------------------
CREATE TABLE region (
  region_id   INT AUTO_INCREMENT PRIMARY KEY,
  region_desc VARCHAR(120) NOT NULL,
  UNIQUE KEY uq_region (region_desc)
) ENGINE=InnoDB;

CREATE TABLE area (
  area_id   INT AUTO_INCREMENT PRIMARY KEY,
  region_id INT NOT NULL,
  area_name VARCHAR(120) NOT NULL,
  UNIQUE KEY uq_area (region_id, area_name),
  FOREIGN KEY (region_id) REFERENCES region(region_id)
) ENGINE=InnoDB;

CREATE TABLE branch (
  branch_id    INT AUTO_INCREMENT PRIMARY KEY,
  branch_code  VARCHAR(20)  NOT NULL,
  branch_name  VARCHAR(160) NOT NULL,
  area_id      INT NOT NULL,
  city_id      INT NOT NULL,
  address      VARCHAR(255),
  bank_group   VARCHAR(60),
  banking_type ENUM('CONVENTIONAL','ISLAMIC') NOT NULL DEFAULT 'CONVENTIONAL',
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_branch_code (branch_code),
  KEY ix_branch_area (area_id),
  KEY ix_branch_city (city_id),
  FOREIGN KEY (area_id) REFERENCES area(area_id),
  FOREIGN KEY (city_id) REFERENCES city(city_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. UTILITIES  (Type -> Provider -> Account)
-- ---------------------------------------------------------------------
CREATE TABLE utility_type (
  utility_type_id INT AUTO_INCREMENT PRIMARY KEY,
  type_name       VARCHAR(40) NOT NULL,
  UNIQUE KEY uq_utility_type (type_name)
) ENGINE=InnoDB;

CREATE TABLE utility_provider (
  provider_id     INT AUTO_INCREMENT PRIMARY KEY,
  ntn             VARCHAR(20) NOT NULL,
  provider_name   VARCHAR(160) NOT NULL,
  utility_type_id INT NOT NULL,
  portal_url      VARCHAR(255),
  scraper_config  JSON,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_provider_ntn (ntn),
  FOREIGN KEY (utility_type_id) REFERENCES utility_type(utility_type_id)
) ENGINE=InnoDB;

CREATE TABLE utility_account (
  account_id    INT AUTO_INCREMENT PRIMARY KEY,
  branch_id     INT NOT NULL,
  provider_id   INT NOT NULL,
  consumer_no   VARCHAR(60) NOT NULL,
  reference_no  VARCHAR(60),
  account_label VARCHAR(120),
  billing_cycle ENUM('MONTHLY','BIMONTHLY','QUARTERLY') NOT NULL DEFAULT 'MONTHLY',
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_provider_consumer (provider_id, consumer_no),
  KEY ix_acct_branch (branch_id),
  KEY ix_acct_provider (provider_id),
  FOREIGN KEY (branch_id)   REFERENCES branch(branch_id),
  FOREIGN KEY (provider_id) REFERENCES utility_provider(provider_id)
) ENGINE=InnoDB;

-- Account change history (plain table; rotation/archive added later)
CREATE TABLE utility_account_change (
  change_id   BIGINT AUTO_INCREMENT PRIMARY KEY,
  account_id  INT NOT NULL,
  field_name  VARCHAR(40) NOT NULL,
  old_value   VARCHAR(255),
  new_value   VARCHAR(255),
  changed_by  INT NOT NULL,
  changed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_acct_change_acct (account_id),
  FOREIGN KEY (account_id) REFERENCES utility_account(account_id),
  FOREIGN KEY (changed_by) REFERENCES admin_user(user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. AUTOMATION  (Scrape job -> Scrape attempt)
-- ---------------------------------------------------------------------
CREATE TABLE scrape_job (
  job_id        BIGINT AUTO_INCREMENT PRIMARY KEY,
  account_id    INT NOT NULL,
  provider_id   INT NOT NULL,
  scheduled_for DATETIME NOT NULL,
  status        ENUM('PENDING','RUNNING','SUCCESS','FAILED','RETRYING','SKIPPED')
                NOT NULL DEFAULT 'PENDING',
  attempt_count INT NOT NULL DEFAULT 0,
  max_attempts  INT NOT NULL DEFAULT 3,
  worker_id     VARCHAR(64),
  last_error    VARCHAR(500),
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_job_status_sched (status, scheduled_for),
  KEY ix_job_account (account_id),
  FOREIGN KEY (account_id)  REFERENCES utility_account(account_id),
 FOREIGN KEY (provider_id) REFERENCES utility_provider(provider_id)
) ENGINE=InnoDB;

CREATE TABLE scrape_attempt (
  attempt_id      BIGINT AUTO_INCREMENT PRIMARY KEY,
  job_id          BIGINT NOT NULL,
  attempt_no      INT NOT NULL,
  started_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at     DATETIME NULL,
  status          ENUM('SUCCESS','FAILED','TIMEOUT') NOT NULL,
  ocr_used        BOOLEAN NOT NULL DEFAULT FALSE,
  ocr_confidence  DECIMAL(5,2) NULL,
  pages_processed INT NULL,
  error_message   VARCHAR(500),
  KEY ix_attempt_job (job_id),
  FOREIGN KEY (job_id) REFERENCES scrape_job(job_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. BILLS  + status history
-- (Immutability enforced later by trigger/grants; kept mutable for now.)
-- ---------------------------------------------------------------------
CREATE TABLE bill (
  bill_id           BIGINT AUTO_INCREMENT PRIMARY KEY,
  account_id        INT NOT NULL,
  billing_month     TINYINT NOT NULL,
  billing_year      SMALLINT NOT NULL,
  issue_date        DATE NULL,
  due_date          DATE NOT NULL,
  amount_payable    DECIMAL(14,2) NOT NULL,
  amount_after_due  DECIMAL(14,2) NULL,
  units_consumed    DECIMAL(12,2) NULL,
  bill_fingerprint  CHAR(64) NOT NULL,
  source_attempt_id BIGINT NULL,
  ocr_confidence    DECIMAL(5,2) NULL,
  retrieved_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_bill_fingerprint (bill_fingerprint),
  KEY ix_bill_account_period (account_id, billing_year, billing_month),
  KEY ix_bill_due (due_date),
  FOREIGN KEY (account_id)        REFERENCES utility_account(account_id),
  FOREIGN KEY (source_attempt_id) REFERENCES scrape_attempt(attempt_id)
) ENGINE=InnoDB;

CREATE TABLE bill_status_history (
  status_id   BIGINT AUTO_INCREMENT PRIMARY KEY,
  bill_id     BIGINT NOT NULL,
  status      ENUM('UNPAID','OVERDUE','PAID') NOT NULL,
  is_manual   BOOLEAN NOT NULL DEFAULT FALSE,
  changed_by  INT NULL,
  note        VARCHAR(255),
  changed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_status_bill (bill_id),
  FOREIGN KEY (bill_id)    REFERENCES bill(bill_id),
  FOREIGN KEY (changed_by) REFERENCES admin_user(user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. ALERTS
-- ---------------------------------------------------------------------
CREATE TABLE alert (
  alert_id        BIGINT AUTO_INCREMENT PRIMARY KEY,
  alert_type      ENUM('OVERDUE_BILL','MISSING_BILL','SCRAPE_FAILURE',
                       'ABNORMAL_SPIKE','SYSTEM_ERROR') NOT NULL,
  severity        ENUM('INFO','WARNING','CRITICAL') NOT NULL DEFAULT 'WARNING',
  branch_id       INT NULL,
  account_id      INT NULL,
  entity_type     VARCHAR(40),
  entity_id       VARCHAR(40),
  message         VARCHAR(500) NOT NULL,
  status          ENUM('OPEN','ACKNOWLEDGED','RESOLVED') NOT NULL DEFAULT 'OPEN',
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  acknowledged_at DATETIME NULL,
  resolved_at     DATETIME NULL,
  resolved_by     INT NULL,
  KEY ix_alert_status_type (status, alert_type),
  KEY ix_alert_branch (branch_id),
  FOREIGN KEY (branch_id)   REFERENCES branch(branch_id),
  FOREIGN KEY (account_id)  REFERENCES utility_account(account_id),
  FOREIGN KEY (resolved_by) REFERENCES admin_user(user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 7. AUDIT LOG  (plain table; immutability + rotation added later)
-- ---------------------------------------------------------------------
CREATE TABLE audit_log (
  audit_id    BIGINT AUTO_INCREMENT PRIMARY KEY,
  actor_id    INT NULL,
  action      VARCHAR(60) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id   VARCHAR(40) NOT NULL,
  before_json JSON NULL,
  after_json  JSON NULL,
  ip_address  VARCHAR(45),
  user_agent  VARCHAR(255),
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_audit_actor (actor_id),
  KEY ix_audit_entity (entity_type, entity_id),
  KEY ix_audit_created (created_at),
  FOREIGN KEY (actor_id) REFERENCES admin_user(user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 8. REPORTING & MONITORING
-- ---------------------------------------------------------------------
CREATE TABLE report_run (
  report_id     BIGINT AUTO_INCREMENT PRIMARY KEY,
  report_type   VARCHAR(60) NOT NULL,
  params_json   JSON,
  output_format ENUM('PDF','XLSX') NOT NULL,
  status        ENUM('PENDING','RUNNING','SUCCESS','FAILED') NOT NULL DEFAULT 'PENDING',
  generated_by  INT NOT NULL,
  started_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at   DATETIME NULL,
  KEY ix_report_type (report_type),
  FOREIGN KEY (generated_by) REFERENCES admin_user(user_id)
) ENGINE=InnoDB;

CREATE TABLE system_metric (
  metric_id    BIGINT AUTO_INCREMENT PRIMARY KEY,
  metric_key   VARCHAR(60) NOT NULL,
  metric_value DECIMAL(14,4) NOT NULL,
  captured_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_metric_key_time (metric_key, captured_at)
) ENGINE=InnoDB;

-- =====================================================================
-- SEED: utility types + the 18 real providers (from supplier list)
-- =====================================================================
INSERT INTO utility_type (type_name) VALUES
  ('Electricity'), ('Gas'), ('Telecom');

INSERT INTO utility_provider (ntn, provider_name, utility_type_id)
SELECT v.ntn, v.name, t.utility_type_id
FROM (
  SELECT '1543137-1' AS ntn,'K-Electric Ltd' AS name,'Electricity' AS type_name UNION ALL
  SELECT '2228080-4','Peshawar Electric Supply Company Ltd','Electricity' UNION ALL
  SELECT '2748840-3','Islamabad Electric Supply Company Ltd','Electricity' UNION ALL
  SELECT '2972920-3','Gujranwala Electric Power Company Ltd','Electricity' UNION ALL
  SELECT '3011207-9','Multan Electric Power Company Ltd','Electricity' UNION ALL
  SELECT '3016682-9','Hyderabad Electric Supply Company Ltd','Electricity' UNION ALL
  SELECT '3041094-7','Lahore Electric Supply Company Ltd','Electricity' UNION ALL
  SELECT '3044052-1','Quetta Electric Supply Company Ltd','Electricity' UNION ALL
  SELECT '3048930-0','Faisalabad Electric Supply Company Ltd','Electricity' UNION ALL
  SELECT '3801689-3','Sukkur Electric Power Company Ltd','Electricity' UNION ALL
  SELECT '9014201-2','Water and Power Development Authority','Electricity' UNION ALL
  SELECT 'B577072-1','Hazara Electric Supply Company Ltd','Electricity' UNION ALL
  SELECT '1218153-6','National Telecommunication Corporation','Telecom' UNION ALL
  SELECT '0801599-6','PTCL','Telecom' UNION ALL
  SELECT '2161818-6','Nayatel (Pvt) Ltd','Telecom' UNION ALL
  SELECT '0801137-7','Sui Northern Gas Pipelines Ltd','Gas' UNION ALL
  SELECT '0712242-0','Sui Southern Gas Company Ltd','Gas'
) AS v
JOIN utility_type t ON t.type_name = v.type_name;

INSERT INTO utility_provider (ntn, provider_name, utility_type_id) VALUES
  ('UNKNOWN-AJKESCO', 'Azad Kashmir Electric Supply Company', 1),
  ('UNKNOWN-GBESCO',  'Gilgit-Baltistan Electric Supply Company', 1);

ALTER TABLE bill
ADD COLUMN consumer_name VARCHAR(160) NULL,
ADD COLUMN gst_amount DECIMAL(14,2) NULL,
ADD COLUMN income_tax_amount DECIMAL(14,2) NULL,
ADD COLUMN arrears DECIMAL(14,2) NULL,
ADD COLUMN current_expense DECIMAL(14,2) NULL;

ALTER TABLE utility_provider
ADD COLUMN gst_no VARCHAR(30) NULL;

-- Nullable gmail on admin_user (tracked in migrations/009_admin_user_gmail.sql)
ALTER TABLE admin_user MODIFY COLUMN gmail VARCHAR(180) NULL DEFAULT NULL;