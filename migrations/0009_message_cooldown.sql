-- Farma Aura anti-spam: minutos que cada telemóvel espera entre mensagens (0 = sem espera, até 10).
-- Só adiciona uma coluna; eventos existentes ficam sem espera.
ALTER TABLE events ADD COLUMN message_cooldown_minutes INTEGER NOT NULL DEFAULT 0;
