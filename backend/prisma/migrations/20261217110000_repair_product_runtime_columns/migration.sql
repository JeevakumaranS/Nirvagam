-- Keep the tenant product schema aligned with the current Prisma model.
ALTER TABLE "products"
  ADD COLUMN IF NOT EXISTS "batch_number" TEXT;
