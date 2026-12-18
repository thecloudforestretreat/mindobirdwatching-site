CREATE TABLE IF NOT EXISTS crm_departure_capacity (
  departure_key TEXT PRIMARY KEY,
  capacity INTEGER CHECK (capacity IS NULL OR capacity BETWEEN 1 AND 999),
  revision INTEGER NOT NULL CHECK (revision > 0),
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL
);
