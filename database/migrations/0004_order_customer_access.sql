ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS customer_access_token_hash CHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS orders_customer_access_token_idx
  ON orders (customer_access_token_hash)
  WHERE customer_access_token_hash IS NOT NULL;

COMMENT ON COLUMN orders.customer_access_token_hash IS
  'Hash SHA-256 do token entregue ao comprador para consultar os ingressos do pedido.';
