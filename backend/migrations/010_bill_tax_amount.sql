-- Add a single combined tax column to `bill`.
--
-- The newer PITC bill format (IESCO 2025+) reports one "TAXES = N" total instead
-- of the older separate "GST" and "INCOME TAX" lines. `tax_amount` stores that
-- single value; `gst_amount` / `income_tax_amount` are retained for older bills
-- and the detailed bill breakdown.
--
-- Backfill: for every existing bill, seed tax_amount from the old two columns so
-- the UI's new single Tax column is populated immediately.
ALTER TABLE bill
    ADD COLUMN tax_amount DECIMAL(14,2) NULL DEFAULT NULL AFTER income_tax_amount;

UPDATE bill
SET tax_amount = COALESCE(gst_amount, 0) + COALESCE(income_tax_amount, 0)
WHERE gst_amount IS NOT NULL OR income_tax_amount IS NOT NULL;
