-- Horário marcado da entrega da cesta (HH:mm), atribuído por família.
ALTER TABLE families ADD COLUMN IF NOT EXISTS benefit_slot_time VARCHAR(5);
