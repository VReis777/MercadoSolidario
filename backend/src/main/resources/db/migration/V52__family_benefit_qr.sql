-- E-mail do responsável (para envio do QR Code de beneficiado) e código único de verificação
ALTER TABLE families ADD COLUMN IF NOT EXISTS email VARCHAR(255);
ALTER TABLE families ADD COLUMN IF NOT EXISTS benefit_code VARCHAR(64);
ALTER TABLE families ADD COLUMN IF NOT EXISTS benefit_code_sent_at TIMESTAMP;
