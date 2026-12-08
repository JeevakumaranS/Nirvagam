ALTER TABLE businesses
  ADD COLUMN IF NOT EXISTS custom_invoice_template_name TEXT,
  ADD COLUMN IF NOT EXISTS custom_invoice_template_css TEXT;
