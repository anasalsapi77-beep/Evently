CREATE OR REPLACE FUNCTION private.get_my_booking_payment_states()
RETURNS TABLE (
  booking_id uuid,
  payment_status text,
  currency text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  RETURN QUERY
  SELECT
    pt.booking_id,
    pt.status,
    upper(pt.currency)
  FROM public.payment_transactions pt
  JOIN public.bookings b ON b.id = pt.booking_id
  WHERE b.user_id = v_user_id;
END;
$function$;

ALTER FUNCTION private.get_my_booking_payment_states() OWNER TO postgres;

REVOKE ALL ON FUNCTION private.get_my_booking_payment_states() FROM PUBLIC;
GRANT ALL ON FUNCTION private.get_my_booking_payment_states() TO authenticated;


CREATE OR REPLACE FUNCTION public.get_my_booking_payment_states()
RETURNS TABLE (
  booking_id uuid,
  payment_status text,
  currency text
)
LANGUAGE sql
SET search_path TO ''
AS $function$
  SELECT * FROM private.get_my_booking_payment_states();
$function$;

ALTER FUNCTION public.get_my_booking_payment_states() OWNER TO postgres;

REVOKE ALL ON FUNCTION public.get_my_booking_payment_states() FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_my_booking_payment_states() TO authenticated;
