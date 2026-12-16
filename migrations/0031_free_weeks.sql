CREATE TABLE free_weeks (
  account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  ends_at timestamptz NOT NULL
);
