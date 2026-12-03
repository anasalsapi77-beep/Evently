ALTER TABLE public.bookings
ADD COLUMN IF NOT EXISTS expires_at timestamptz;
