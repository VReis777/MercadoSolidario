-- Confirmação de presença: família respondeu que entendeu os critérios do QR.
ALTER TABLE families ADD COLUMN IF NOT EXISTS benefit_confirmed_at TIMESTAMP;

-- Cadastro de beneficiados encerrado (projeto e formulário avulso).
-- Para reabrir, trocar o valor para 'false' em system_settings.
INSERT INTO system_settings (setting_key, setting_value, description, updated_at)
SELECT 'beneficiary.registration.closed', 'true',
       'Quando true, os cadastros públicos de beneficiados ficam encerrados', CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM system_settings WHERE setting_key = 'beneficiary.registration.closed');
