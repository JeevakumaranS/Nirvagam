-- Subscription lifecycle metadata and history. Non-destructive and safe for existing tenants.
ALTER TABLE platform.subscriptions
  ADD COLUMN IF NOT EXISTS subscription_type VARCHAR(20) NOT NULL DEFAULT 'PAID',
  ADD COLUMN IF NOT EXISTS amount NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS renewal_period_days INT,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES platform.identities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS reason TEXT;
ALTER TABLE platform.subscriptions
  ADD COLUMN IF NOT EXISTS plan_label VARCHAR(120);
ALTER TABLE platform.subscriptions
  ADD COLUMN IF NOT EXISTS paused_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pause_reason TEXT;
UPDATE platform.subscriptions
SET plan_label = CASE
  WHEN subscription_type = 'TRIAL' THEN 'Free trial'
  WHEN COALESCE(renewal_period_days, CEIL(EXTRACT(EPOCH FROM (current_period_end - current_period_start)) / 86400)::int) >= 365 THEN 'Yearly plan'
  WHEN COALESCE(renewal_period_days, CEIL(EXTRACT(EPOCH FROM (current_period_end - current_period_start)) / 86400)::int) BETWEEN 28 AND 31 THEN 'Monthly plan'
  ELSE 'Custom plan'
END
WHERE plan_label IS NULL;

CREATE INDEX IF NOT EXISTS idx_platform_subscriptions_effective
  ON platform.subscriptions(tenant_id, status, current_period_start, current_period_end);

CREATE TABLE IF NOT EXISTS platform.subscription_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES platform.tenants(id) ON DELETE CASCADE,
  subscription_id UUID REFERENCES platform.subscriptions(id) ON DELETE SET NULL,
  action VARCHAR(50) NOT NULL,
  previous_values JSONB NOT NULL DEFAULT '{}'::jsonb,
  new_values JSONB NOT NULL DEFAULT '{}'::jsonb,
  reason TEXT,
  actor_id UUID REFERENCES platform.identities(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_subscription_history_tenant
  ON platform.subscription_history(tenant_id, created_at DESC);

ALTER TABLE platform.subscription_payments
  ADD COLUMN IF NOT EXISTS payment_method VARCHAR(40),
  ADD COLUMN IF NOT EXISTS transaction_reference VARCHAR(120),
  ADD COLUMN IF NOT EXISTS remarks TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_payment_reference
  ON platform.subscription_payments(transaction_reference)
  WHERE transaction_reference IS NOT NULL;
