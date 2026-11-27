-- The live database already has this column, but the original migration history
-- did not create it. This idempotent migration restores parity in local resets.
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'USD';

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.events'::regclass
      AND conname = 'events_currency_check'
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_currency_check
      CHECK (currency IN ('USD', 'MYR'));
  END IF;
END
$migration$;
