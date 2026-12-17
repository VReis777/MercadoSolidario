-- Check-in do beneficiado: horário em que a família deu entrada para a entrega.
ALTER TABLE families ADD COLUMN IF NOT EXISTS benefit_checked_in_at TIMESTAMP;
