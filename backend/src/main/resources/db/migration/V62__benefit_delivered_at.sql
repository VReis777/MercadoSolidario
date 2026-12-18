-- Hora do check-out: quando a família confirmou a entrega e foi beneficiada.
ALTER TABLE families ADD COLUMN IF NOT EXISTS benefit_delivered_at TIMESTAMP;
