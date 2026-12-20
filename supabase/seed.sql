-- LOCAL DEVELOPMENT DATA ONLY.
-- Supabase runs this file after migrations during `supabase db reset --local`.
-- Do not copy these sample records to the production database.

-- A local organizer owns the public demo events. The auth trigger creates its profile.
INSERT INTO auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  is_sso_user,
  is_anonymous
)
VALUES (
  '00000000-0000-0000-0000-000000000000',
  'e0000000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'evently-demo-organizer@example.test',
  '',
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"full_name":"Evently Demo Organizer"}'::jsonb,
  now(),
  now(),
  false,
  false
)
ON CONFLICT (id) DO NOTHING;

UPDATE public.profiles
SET role = 'organizer', full_name = 'Evently Demo Organizer'
WHERE id = 'e0000000-0000-4000-8000-000000000001';

INSERT INTO public.events (
  id, organizer_id, title, description, category,
  venue_name, address, city, starts_at, ends_at,
  image_url, price, currency, capacity, status
)
VALUES
  (
    'e1000000-0000-4000-8000-000000000001',
    'e0000000-0000-4000-8000-000000000001',
    'Kuala Lumpur Live Music Night',
    'A local demo listing for the Evently music experience. Enjoy live performances and an energetic evening.',
    'Music', 'The Riverfront Hall', 'Jalan Tun Razak', 'Kuala Lumpur',
    now() + interval '10 days', now() + interval '10 days 3 hours',
    NULL, 45.00, 'MYR', 250, 'published'
  ),
  (
    'e1000000-0000-4000-8000-000000000002',
    'e0000000-0000-4000-8000-000000000001',
    'Future Technology Forum',
    'A sample technology gathering featuring product talks, practical demonstrations and community networking.',
    'Technology', 'KL Convention Centre', 'Kuala Lumpur City Centre', 'Kuala Lumpur',
    now() + interval '16 days', now() + interval '16 days 5 hours',
    NULL, 99.00, 'MYR', 400, 'published'
  ),
  (
    'e1000000-0000-4000-8000-000000000003',
    'e0000000-0000-4000-8000-000000000001',
    'Creative Business Connect',
    'A sample evening for founders, independent teams and creative professionals to meet and exchange ideas.',
    'Business', 'The Exchange', 'Tun Razak Exchange', 'Kuala Lumpur',
    now() + interval '22 days', now() + interval '22 days 2 hours',
    NULL, 35.00, 'MYR', 120, 'published'
  ),
  (
    'e1000000-0000-4000-8000-000000000004',
    'e0000000-0000-4000-8000-000000000001',
    'Community Football Weekend',
    'A sample sports event to demonstrate category imagery, event dates and ticket pricing.',
    'Sports', 'National Sports Complex', 'Bukit Jalil', 'Kuala Lumpur',
    now() + interval '28 days', now() + interval '28 days 4 hours',
    NULL, 25.00, 'MYR', 500, 'published'
  ),
  (
    'e1000000-0000-4000-8000-000000000005',
    'e0000000-0000-4000-8000-000000000001',
    'Contemporary Art Walk',
    'A sample gallery experience exploring contemporary work and local creative voices.',
    'Arts', 'Ilham Gallery', 'Jalan Binjai', 'Kuala Lumpur',
    now() + interval '34 days', now() + interval '34 days 2 hours',
    NULL, 18.00, 'MYR', 90, 'published'
  ),
  (
    'e1000000-0000-4000-8000-000000000006',
    'e0000000-0000-4000-8000-000000000001',
    'Malaysian Food Discovery',
    'A sample food event showcasing a variety of flavours and a relaxed community atmosphere.',
    'Food', 'Central Market', 'Jalan Hang Kasturi', 'Kuala Lumpur',
    now() + interval '40 days', now() + interval '40 days 3 hours',
    NULL, 55.00, 'MYR', 180, 'published'
  ),
  (
    'e1000000-0000-4000-8000-000000000007',
    'e0000000-0000-4000-8000-000000000001',
    'Sunrise Wellness Session',
    'A sample outdoor wellness session with guided movement, breathing and a calm morning setting.',
    'Wellness', 'KLCC Park', 'Kuala Lumpur City Centre', 'Kuala Lumpur',
    now() + interval '46 days', now() + interval '46 days 90 minutes',
    NULL, 0.00, 'MYR', 80, 'published'
  ),
  (
    'e1000000-0000-4000-8000-000000000008',
    'e0000000-0000-4000-8000-000000000001',
    'Practical Design Workshop',
    'A sample hands-on workshop for people who want to learn, collaborate and make something together.',
    'Education', 'Common Ground', 'Bangsar South', 'Kuala Lumpur',
    now() + interval '52 days', now() + interval '52 days 3 hours',
    NULL, 29.00, 'MYR', 60, 'published'
  ),
  (
    'e1000000-0000-4000-8000-000000000009',
    'e0000000-0000-4000-8000-000000000001',
    'City Lights Community Festival',
    'A sample outdoor festival listing used to verify image fallbacks and event card layout.',
    'Festival', 'River of Life', 'Masjid Jamek', 'Kuala Lumpur',
    now() + interval '58 days', now() + interval '58 days 4 hours',
    NULL, 15.00, 'MYR', 600, 'published'
  ),
  (
    'e1000000-0000-4000-8000-000000000010',
    'e0000000-0000-4000-8000-000000000001',
    'Rooftop Indie Sessions',
    'A sample open-air evening of independent artists with city views and an intimate crowd.',
    'Music', 'Skyline Terrace', 'Bukit Bintang', 'Kuala Lumpur',
    now() + interval '64 days', now() + interval '64 days 3 hours',
    NULL, 38.00, 'MYR', 140, 'published'
  )
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  venue_name = EXCLUDED.venue_name,
  address = EXCLUDED.address,
  city = EXCLUDED.city,
  starts_at = EXCLUDED.starts_at,
  ends_at = EXCLUDED.ends_at,
  image_url = EXCLUDED.image_url,
  price = EXCLUDED.price,
  currency = EXCLUDED.currency,
  capacity = EXCLUDED.capacity,
  status = EXCLUDED.status;
