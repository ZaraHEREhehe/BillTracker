-- Add requested_username and requested_password_hash to access_request
-- These store the applicant's desired credentials when submitting a request.
ALTER TABLE access_request
    ADD COLUMN requested_username VARCHAR(64) NULL AFTER requested_region_id,
    ADD COLUMN requested_password_hash VARCHAR(256) NULL AFTER requested_username;
