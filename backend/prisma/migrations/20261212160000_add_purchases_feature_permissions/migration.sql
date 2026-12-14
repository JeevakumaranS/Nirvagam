INSERT INTO permissions (resource, action, description)
VALUES
  ('purchases', 'access_purchases', 'Purchases & GRN: access purchases'),
  ('purchases', 'direct_purchase_invoice', 'Purchases & GRN: direct purchase invoice'),
  ('purchases', 'purchase_request', 'Purchases & GRN: purchase request'),
  ('purchases', 'purchase_order', 'Purchases & GRN: purchase orders'),
  ('purchases', 'goods_received', 'Purchases & GRN: goods received'),
  ('purchases', 'purchase_invoice', 'Purchases & GRN: purchase invoice'),
  ('purchases', 'print_export', 'Purchases & GRN: print and export'),
  ('purchases', 'edit', 'Purchases & GRN: edit'),
  ('purchases', 'cancel', 'Purchases & GRN: cancel'),
  ('purchases', 'reverse', 'Purchases & GRN: reverse')
ON CONFLICT (resource, action) DO UPDATE SET description = EXCLUDED.description;
