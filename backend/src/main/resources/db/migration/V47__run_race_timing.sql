-- Adiciona gênero na inscrição (para premiação 7KM)
ALTER TABLE run_registrations ADD COLUMN IF NOT EXISTS gender VARCHAR(1);

-- Tabela de chegadas (cronômetro)
CREATE TABLE IF NOT EXISTS run_arrivals (
  id BIGSERIAL PRIMARY KEY,
  registration_id BIGINT NOT NULL REFERENCES run_registrations(id),
  bib_number INTEGER NOT NULL,
  modality VARCHAR(10) NOT NULL,
  gender VARCHAR(1),
  arrival_time TIMESTAMP NOT NULL DEFAULT NOW(),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_run_arrivals_modality ON run_arrivals(modality);
CREATE INDEX IF NOT EXISTS idx_run_arrivals_arrival ON run_arrivals(arrival_time);
