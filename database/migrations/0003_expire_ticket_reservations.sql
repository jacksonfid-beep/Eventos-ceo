CREATE OR REPLACE FUNCTION expire_ticket_reservations(p_limit INTEGER DEFAULT 1000)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_reservation RECORD;
  v_expired INTEGER := 0;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 10000 THEN
    RAISE EXCEPTION 'Limite de expiração inválido';
  END IF;

  FOR v_reservation IN
    SELECT sr.id, sr.order_id, sr.lot_id, sr.quantity
      FROM stock_reservations sr
     WHERE sr.status = 'reserved'
       AND sr.expires_at <= now()
     ORDER BY sr.expires_at, sr.id
     LIMIT p_limit
     FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE ticket_lots
       SET reserved_count = reserved_count - v_reservation.quantity,
           updated_at = now()
     WHERE id = v_reservation.lot_id
       AND reserved_count >= v_reservation.quantity;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Contagem de reserva inconsistente para o lote %', v_reservation.lot_id;
    END IF;

    UPDATE stock_reservations
       SET status = 'expired', released_at = now()
     WHERE id = v_reservation.id
       AND status = 'reserved';

    IF FOUND THEN
      UPDATE orders
         SET status = 'cancelled', updated_at = now()
       WHERE id = v_reservation.order_id
         AND status = 'pending';
      v_expired := v_expired + 1;
    END IF;
  END LOOP;

  RETURN v_expired;
END;
$$;

COMMENT ON FUNCTION expire_ticket_reservations(INTEGER) IS
  'Libera reservas vencidas e cancela pedidos pendentes de forma idempotente.';

CREATE INDEX IF NOT EXISTS stock_reservations_expiration_idx
  ON stock_reservations (expires_at, id)
  WHERE status = 'reserved';
