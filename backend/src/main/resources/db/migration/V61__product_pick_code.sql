-- Código curto de bipagem (001, 002...) na ordem de cadastro dos produtos.
-- A numeração dos produtos já existentes é preenchida na inicialização
-- (PickCodeInitializer), em ordem de id.
ALTER TABLE products ADD COLUMN IF NOT EXISTS pick_code VARCHAR(10);
