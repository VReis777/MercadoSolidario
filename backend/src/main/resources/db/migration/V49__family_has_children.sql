-- Flag de criancas no cadastro publico de familias
ALTER TABLE families ADD COLUMN IF NOT EXISTS has_children BOOLEAN DEFAULT FALSE;
