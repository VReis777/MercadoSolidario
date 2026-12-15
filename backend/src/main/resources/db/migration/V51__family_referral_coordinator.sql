-- Nome da pessoa responsável pelo projeto que indicou o cadastro (cadastros via planilha de projeto)
ALTER TABLE families ADD COLUMN IF NOT EXISTS referral_coordinator VARCHAR(255);
