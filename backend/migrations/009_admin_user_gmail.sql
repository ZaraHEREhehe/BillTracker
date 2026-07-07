-- Track the gmail column on admin_user and align the ORM with the live schema.
-- On existing installs where the column was added manually as NOT NULL:
--   MODIFY makes it nullable so inserts work without specifying a value.
-- On fresh installs (column does not yet exist):
--   Uncomment the ADD COLUMN line and run it first.
-- ALTER TABLE admin_user ADD COLUMN gmail VARCHAR(180) NULL DEFAULT NULL;
ALTER TABLE admin_user MODIFY COLUMN gmail VARCHAR(180) NULL DEFAULT NULL;
