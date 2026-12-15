BEGIN;

-- Financial-year boundaries are owned by tenant accounting periods, not by
-- the super-admin registration profile. Remove the obsolete platform columns
-- while keeping tenant fiscal_periods/financial_years intact.
ALTER TABLE IF EXISTS platform.business_profiles
  DROP COLUMN IF EXISTS financial_year_start,
  DROP COLUMN IF EXISTS financial_year_end;

ALTER TABLE IF EXISTS platform.business_profiles
  DROP CONSTRAINT IF EXISTS chk_business_profile_financial_year;

COMMIT;
