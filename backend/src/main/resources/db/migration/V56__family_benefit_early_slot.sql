-- Prioridade de horário para famílias sem WhatsApp: marcar para os primeiros horários da entrega.
ALTER TABLE families ADD COLUMN IF NOT EXISTS benefit_early_slot BOOLEAN DEFAULT FALSE;
