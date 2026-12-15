-- SMS Finance Wallet — Initial PostgreSQL Schema (Flyway V1)
-- Enforces fixed-precision decimal monetary storage (NUMERIC(19, 2)) and double-entry ledger rules.

CREATE TABLE users (
    id              UUID PRIMARY KEY,
    full_name       VARCHAR(120) NOT NULL,
    email           VARCHAR(255) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_preferences (
    user_id                     UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    country                     VARCHAR(64) NOT NULL DEFAULT 'India',
    currency                    VARCHAR(3) NOT NULL DEFAULT 'INR',
    timezone                    VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    date_format                 VARCHAR(16) NOT NULL DEFAULT 'DD/MM/YYYY',
    theme                       VARCHAR(16) NOT NULL DEFAULT 'light',
    monthly_income_target       NUMERIC(19, 2) NOT NULL DEFAULT 0.00,
    privacy_hide_balances       BOOLEAN NOT NULL DEFAULT FALSE,
    sms_detection_consent       BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE accounts (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name                VARCHAR(120) NOT NULL,
    institution         VARCHAR(120) NOT NULL,
    account_type        VARCHAR(32) NOT NULL,
    account_mask        VARCHAR(8) NOT NULL DEFAULT '0000',
    currency            VARCHAR(3) NOT NULL DEFAULT 'INR',
    opening_balance     NUMERIC(19, 2) NOT NULL DEFAULT 0.00,
    credit_limit        NUMERIC(19, 2),
    include_in_totals   BOOLEAN NOT NULL DEFAULT TRUE,
    archived            BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_accounts_user ON accounts(user_id) WHERE archived = FALSE;

CREATE TABLE categories (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id           UUID REFERENCES categories(id) ON DELETE SET NULL,
    name                VARCHAR(80) NOT NULL,
    kind                VARCHAR(16) NOT NULL CHECK (kind IN ('INCOME', 'EXPENSE')),
    color_hex           VARCHAR(16) NOT NULL DEFAULT '#059669',
    icon_name           VARCHAR(40) NOT NULL DEFAULT 'Tag',
    is_default          BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE transactions (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    account_id          UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    to_account_id       UUID REFERENCES accounts(id) ON DELETE RESTRICT,
    transfer_group_id   UUID,
    tx_type             VARCHAR(32) NOT NULL CHECK (
                            tx_type IN ('INCOME', 'EXPENSE', 'TRANSFER', 'REFUND', 'CREDIT_CARD_PAYMENT', 'ADJUSTMENT')
                        ),
    amount              NUMERIC(19, 2) NOT NULL CHECK (amount > 0),
    currency            VARCHAR(3) NOT NULL DEFAULT 'INR',
    tx_date             DATE NOT NULL,
    category_id         UUID REFERENCES categories(id) ON DELETE SET NULL,
    merchant            VARCHAR(160) NOT NULL,
    description         TEXT NOT NULL DEFAULT '',
    payment_method      VARCHAR(48) NOT NULL DEFAULT 'UPI',
    reference_number    VARCHAR(80),
    notes               TEXT NOT NULL DEFAULT '',
    source              VARCHAR(32) NOT NULL DEFAULT 'MANUAL',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_transactions_user_date ON transactions(user_id, tx_date DESC);
CREATE INDEX idx_transactions_account ON transactions(account_id, tx_date DESC);

CREATE TABLE transaction_splits (
    id                  UUID PRIMARY KEY,
    transaction_id      UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    category_id         UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    amount              NUMERIC(19, 2) NOT NULL CHECK (amount > 0),
    note                VARCHAR(255)
);

CREATE TABLE ledger_entries (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    transaction_id      UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    account_id          UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    debit_amount        NUMERIC(19, 2) NOT NULL DEFAULT 0.00 CHECK (debit_amount >= 0),
    credit_amount       NUMERIC(19, 2) NOT NULL DEFAULT 0.00 CHECK (credit_amount >= 0),
    entry_date          DATE NOT NULL,
    entry_kind          VARCHAR(32) NOT NULL,
    memo                VARCHAR(255) NOT NULL DEFAULT '',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ledger_account_date ON ledger_entries(account_id, entry_date);

CREATE TABLE budgets (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name                VARCHAR(120) NOT NULL,
    period              VARCHAR(24) NOT NULL DEFAULT 'MONTHLY',
    month_key           VARCHAR(7) NOT NULL,
    total_limit         NUMERIC(19, 2) NOT NULL CHECK (total_limit > 0),
    carry_over_unused   BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE budget_categories (
    id                  UUID PRIMARY KEY,
    budget_id           UUID NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
    category_id         UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    limit_amount        NUMERIC(19, 2) NOT NULL CHECK (limit_amount > 0),
    UNIQUE (budget_id, category_id)
);

CREATE TABLE savings_goals (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name                VARCHAR(120) NOT NULL,
    goal_type           VARCHAR(32) NOT NULL,
    target_amount       NUMERIC(19, 2) NOT NULL CHECK (target_amount > 0),
    saved_amount        NUMERIC(19, 2) NOT NULL DEFAULT 0.00,
    target_date         DATE NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE goal_contributions (
    id                  UUID PRIMARY KEY,
    goal_id             UUID NOT NULL REFERENCES savings_goals(id) ON DELETE CASCADE,
    account_id          UUID REFERENCES accounts(id) ON DELETE SET NULL,
    amount              NUMERIC(19, 2) NOT NULL CHECK (amount > 0),
    contribution_date   DATE NOT NULL,
    note                VARCHAR(255) NOT NULL DEFAULT ''
);

CREATE TABLE recurring_payments (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    account_id          UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    category_id         UUID REFERENCES categories(id) ON DELETE SET NULL,
    name                VARCHAR(120) NOT NULL,
    merchant            VARCHAR(120) NOT NULL,
    amount              NUMERIC(19, 2) NOT NULL CHECK (amount > 0),
    previous_amount     NUMERIC(19, 2),
    frequency           VARCHAR(24) NOT NULL,
    next_due_date       DATE NOT NULL,
    is_essential        BOOLEAN NOT NULL DEFAULT FALSE,
    active              BOOLEAN NOT NULL DEFAULT TRUE,
    last_paid_date      DATE
);

CREATE TABLE scenarios (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name                VARCHAR(160) NOT NULL,
    scenario_type       VARCHAR(32) NOT NULL,
    inputs_json         JSONB NOT NULL,
    result_json         JSONB NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE financial_insights (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    insight_type        VARCHAR(32) NOT NULL,
    severity            VARCHAR(16) NOT NULL,
    title               VARCHAR(200) NOT NULL,
    explanation         TEXT NOT NULL,
    calculation         TEXT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE financial_snapshots (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    snapshot_date       DATE NOT NULL,
    net_worth           NUMERIC(19, 2) NOT NULL,
    health_score        INTEGER NOT NULL
);

CREATE TABLE notifications (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category            VARCHAR(32) NOT NULL,
    severity            VARCHAR(16) NOT NULL,
    title               VARCHAR(160) NOT NULL,
    message             TEXT NOT NULL,
    is_read             BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE import_batches (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source              VARCHAR(16) NOT NULL,
    file_name           VARCHAR(255),
    total_parsed        INTEGER NOT NULL DEFAULT 0,
    imported_count      INTEGER NOT NULL DEFAULT 0,
    duplicates_skipped  INTEGER NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE imported_transactions (
    id                  UUID PRIMARY KEY,
    batch_id            UUID NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
    transaction_data    JSONB NOT NULL,
    status              VARCHAR(24) NOT NULL DEFAULT 'CONFIRMED'
);
