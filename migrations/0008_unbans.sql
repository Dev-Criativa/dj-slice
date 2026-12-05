-- Registo de bans levantados no Farma Aura, para o telemóvel do convidado mostrar
-- "A TUA AURA VOLTOU ! FOSTE DESBANIDO." mesmo que não tenha visto o ban acontecer.
-- Só adiciona uma tabela; não altera dados existentes.
CREATE TABLE IF NOT EXISTS unbans (
  event_id INTEGER NOT NULL,
  voter_key TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(event_id,voter_key)
);
