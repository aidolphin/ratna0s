-- Migration 014: Bank statements and payment reconciliation
CREATE TABLE IF NOT EXISTS bank_statements (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  statement_name TEXT NOT NULL,
  statement_date TEXT NOT NULL,
  source         TEXT NOT NULL DEFAULT 'manual', -- manual, csv_upload
  status         TEXT NOT NULL DEFAULT 'open', -- open, reconciled, closed
  opening_balance_cents BIGINT NOT NULL DEFAULT 0,
  closing_balance_cents BIGINT NOT NULL DEFAULT 0,
  notes          TEXT DEFAULT '',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bank_statements_shop_id ON bank_statements(shop_id);
CREATE INDEX IF NOT EXISTS idx_bank_statements_status ON bank_statements(status);
CREATE INDEX IF NOT EXISTS idx_bank_statements_date ON bank_statements(statement_date);

-- Bank statement lines (individual transactions from bank)
CREATE TABLE IF NOT EXISTS bank_statement_lines (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  bank_statement_id TEXT NOT NULL REFERENCES bank_statements(id) ON DELETE CASCADE,
  transaction_date TEXT NOT NULL,
  description    TEXT NOT NULL,
  reference      TEXT DEFAULT '',
  amount_cents   BIGINT NOT NULL DEFAULT 0, -- positive = credit, negative = debit
  type           TEXT NOT NULL DEFAULT 'other', -- deposit, withdrawal, payment, receipt, other
  status         TEXT NOT NULL DEFAULT 'unreconciled', -- unreconciled, matched, excluded
  matched_to_type TEXT DEFAULT '', -- sale, customer_advance, supplier_payment, expense, other
  matched_to_id   TEXT DEFAULT '',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bank_statement_lines_stmt_id ON bank_statement_lines(bank_statement_id);
CREATE INDEX IF NOT EXISTS idx_bank_statement_lines_shop_id ON bank_statement_lines(shop_id);
CREATE INDEX IF NOT EXISTS idx_bank_statement_lines_status ON bank_statement_lines(status);
CREATE INDEX IF NOT EXISTS idx_bank_statement_lines_date ON bank_statement_lines(transaction_date);

-- Bank reconciliations
CREATE TABLE IF NOT EXISTS bank_reconciliations (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  bank_statement_id TEXT NOT NULL REFERENCES bank_statements(id) ON DELETE CASCADE,
  reconciliation_date TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'draft', -- draft, completed
  book_balance_cents BIGINT NOT NULL DEFAULT 0,
  bank_balance_cents BIGINT NOT NULL DEFAULT 0,
  difference_cents BIGINT NOT NULL DEFAULT 0,
  notes          TEXT DEFAULT '',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_bank_reconciliations_shop_id ON bank_reconciliations(shop_id);
CREATE INDEX IF NOT EXISTS idx_bank_reconciliations_stmt_id ON bank_reconciliations(bank_statement_id);
CREATE INDEX IF NOT EXISTS idx_bank_reconciliations_status ON bank_reconciliations(status);

-- Reconciliation matches (bank line to internal record)
CREATE TABLE IF NOT EXISTS reconciliation_matches (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  bank_reconciliation_id TEXT NOT NULL REFERENCES bank_reconciliations(id) ON DELETE CASCADE,
  bank_statement_line_id TEXT NOT NULL REFERENCES bank_statement_lines(id) ON DELETE CASCADE,
  matched_to_type TEXT NOT NULL, -- sale, customer_advance, supplier_payment, expense, other
  matched_to_id   TEXT NOT NULL,
  amount_cents    BIGINT NOT NULL DEFAULT 0,
  matched_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reconciliation_matches_recon_id ON reconciliation_matches(bank_reconciliation_id);
CREATE INDEX IF NOT EXISTS idx_reconciliation_matches_shop_id ON reconciliation_matches(shop_id);
CREATE INDEX IF NOT EXISTS idx_reconciliation_matches_bank_line ON reconciliation_matches(bank_statement_line_id);
