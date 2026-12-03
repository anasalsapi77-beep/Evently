DO $migration$
DECLARE
  v_definition text;
  v_updated_definition text;

  v_pattern text :=
    'and[[:space:]]*\([[:space:]]*\(a\.payouts_enabled=true and a\.onboarding_complete=true\)[[:space:]]+or exists[[:space:]]*\([[:space:]]*select 1[[:space:]]+from private\.local_test_checkout_settings s[[:space:]]+where s\.singleton=true[[:space:]]+and s\.allow_checkout_without_payouts=true[[:space:]]*\)[[:space:]]*\)';

  v_guard text :=
    'a.payouts_enabled=true and a.onboarding_complete=true';

BEGIN
  SELECT pg_get_functiondef(
    'private.create_paid_booking(uuid, integer)'::regprocedure
  )
  INTO v_definition;

  IF position('local_test_checkout_settings' IN v_definition) > 0 THEN

    v_updated_definition := regexp_replace(
      v_definition,
      v_pattern,
      'and a.payouts_enabled=true and a.onboarding_complete=true'
    );

    IF v_updated_definition = v_definition
       OR position('local_test_checkout_settings' IN v_updated_definition) > 0
       OR position(v_guard IN v_updated_definition) = 0
    THEN
      RAISE EXCEPTION 'Could not safely remove the local test checkout override.';
    END IF;

    EXECUTE v_updated_definition;

  ELSE
    IF position(v_guard IN v_definition) = 0 THEN
      RAISE EXCEPTION 'Original Stripe readiness condition was not found.';
    END IF;
  END IF;
END;
$migration$;

DROP TABLE IF EXISTS private.local_test_checkout_settings;