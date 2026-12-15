-- Canal de origem do cadastro publico (SITE ou INSTAGRAM)
ALTER TABLE families ADD COLUMN IF NOT EXISTS registration_channel VARCHAR(20);
UPDATE families SET registration_channel = 'SITE' WHERE registration_channel IS NULL;
