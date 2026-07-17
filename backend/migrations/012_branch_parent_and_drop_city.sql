-- Branch network re-org (part 1 of 2 — schema).
--
-- 1) parent_branch_id: the new AKBL Branch Network file has a "Sub-Branches" sheet
--    where each sub-branch names its Base Branch Code. Model that as a nullable
--    self-FK so a sub-branch points at its main branch. NULL = a main branch.
--
-- 2) Drop city_id: the new file locates a branch by AREA + REGION only and carries
--    no City column. Rather than leave a mandatory column we can't populate (or
--    litter it with NULLs), city is removed from the branch record entirely.
--    The `city` table itself is left in place — only the branch link is dropped.
--
-- Part 2 (the data move: new regions/areas, re-pointing branches, new branches,
-- sub-branch links) is applied by scripts/apply_branch_network.py.

ALTER TABLE branch
    ADD COLUMN parent_branch_id INT NULL DEFAULT NULL AFTER area_id;

ALTER TABLE branch
    ADD CONSTRAINT fk_branch_parent
    FOREIGN KEY (parent_branch_id) REFERENCES branch (branch_id);

-- branch_ibfk_2 is the city FK (verified via information_schema before writing this).
ALTER TABLE branch DROP FOREIGN KEY branch_ibfk_2;
ALTER TABLE branch DROP COLUMN city_id;
