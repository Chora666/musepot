CREATE TABLE mp_installation (
  id INTEGER PRIMARY KEY CHECK(id=1), scope TEXT NOT NULL, state TEXT NOT NULL,
  expires INTEGER NOT NULL, ledger TEXT NOT NULL, delivery TEXT, seq INTEGER NOT NULL, body TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, calibration INTEGER NOT NULL DEFAULT 0, service_receipt TEXT
);
CREATE TABLE mp_owner_check (
  id INTEGER PRIMARY KEY CHECK(id=1), scope TEXT NOT NULL, checked_at INTEGER NOT NULL CHECK(checked_at>0),
  trial_until INTEGER NOT NULL DEFAULT 0, trial_sealed INTEGER,
  trial_seq INTEGER NOT NULL DEFAULT 0, trial_body TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE mp_transfer_parts (
  scope TEXT NOT NULL, digest TEXT NOT NULL, base64 TEXT NOT NULL,
  PRIMARY KEY(scope,digest)
);
