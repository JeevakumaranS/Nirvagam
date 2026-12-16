ALTER TABLE "branches" ADD COLUMN IF NOT EXISTS "pan" TEXT;

WITH primary_branches AS (
  SELECT DISTINCT ON (business_id) id, business_id
  FROM "branches"
  ORDER BY business_id, is_head_office DESC, created_at ASC, id ASC
),
default_gstin AS (
  SELECT DISTINCT ON (business_id) business_id, gstin
  FROM "gst_registrations"
  ORDER BY business_id, is_default DESC, created_at ASC, id ASC
)
UPDATE "branches" AS branch
SET
  pan = COALESCE(branch.pan, business.pan),
  gstin = COALESCE(branch.gstin, default_gstin.gstin)
FROM primary_branches
JOIN "businesses" AS business ON business.id = primary_branches.business_id
LEFT JOIN default_gstin ON default_gstin.business_id = primary_branches.business_id
WHERE branch.id = primary_branches.id
  AND (branch.pan IS NULL OR branch.gstin IS NULL);
