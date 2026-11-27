CREATE OR REPLACE VIEW public.public_event_organizers
WITH (security_barrier = true, security_invoker = true)
AS
SELECT DISTINCT
  p.id AS organizer_id,
  p.full_name
FROM public.profiles AS p
WHERE EXISTS (
  SELECT 1
  FROM public.events AS e
  WHERE e.organizer_id = p.id
    AND e.status = 'published'
);