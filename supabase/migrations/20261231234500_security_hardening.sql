-- Security hardening (audit Dec 31 2026). All callers of these functions use
-- the service-role client, so revoking client access breaks nothing.

-- 1. Purchase/ticket admin functions were executable by anon/authenticated.
REVOKE ALL ON FUNCTION public.admin_confirm_purchase(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_reject_purchase(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_revert_purchase(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assign_random_tickets(uuid, integer, uuid) FROM PUBLIC, anon, authenticated;

-- 4. Superadmin stats and quota functions were callable by anyone.
REVOKE ALL ON FUNCTION public.superadmin_dashboard_stats() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.superadmin_org_period_stats(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.superadmin_raffle_ticket_counts(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.org_ticket_quota(uuid) FROM PUBLIC, anon, authenticated;
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname = 'assert_org_ticket_quota' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;

-- Stop new public functions from getting EXECUTE for clients by default.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

-- 2. Members could give their org a paid plan by editing billing columns.
CREATE OR REPLACE FUNCTION public.protect_org_billing() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF auth.role() = 'service_role' OR current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.plan := 'free'; NEW.plan_override := NULL; NEW.billing_legacy := false;
    NEW.stripe_customer_id := NULL; NEW.stripe_subscription_id := NULL;
    NEW.stripe_subscription_status := NULL; NEW.trial_used_at := NULL; NEW.custom_domain := NULL;
  ELSE
    NEW.plan := OLD.plan; NEW.plan_override := OLD.plan_override; NEW.billing_legacy := OLD.billing_legacy;
    NEW.stripe_customer_id := OLD.stripe_customer_id; NEW.stripe_subscription_id := OLD.stripe_subscription_id;
    NEW.stripe_subscription_status := OLD.stripe_subscription_status; NEW.trial_used_at := OLD.trial_used_at;
    NEW.custom_domain := OLD.custom_domain;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS organizations_protect_billing ON public.organizations;
CREATE TRIGGER organizations_protect_billing BEFORE INSERT OR UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.protect_org_billing();

CREATE OR REPLACE FUNCTION public.protect_raffle_grandfathered() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF auth.role() = 'service_role' OR current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.sales_grandfathered := false;
  ELSE
    NEW.sales_grandfathered := OLD.sales_grandfathered;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS raffles_protect_grandfathered ON public.raffles;
CREATE TRIGGER raffles_protect_grandfathered BEFORE INSERT OR UPDATE ON public.raffles
  FOR EACH ROW EXECUTE FUNCTION public.protect_raffle_grandfathered();

-- 3. Storage: any organizer could read every org's receipts and edit any org's images.
DROP POLICY IF EXISTS vouchers_member_read ON storage.objects;
DROP POLICY IF EXISTS vouchers_member_write ON storage.objects;
DROP POLICY IF EXISTS raffle_images_member_write ON storage.objects;
DROP POLICY IF EXISTS raffle_images_member_update ON storage.objects;
DROP POLICY IF EXISTS raffle_images_member_delete ON storage.objects;
CREATE POLICY vouchers_member_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'vouchers' AND public.is_org_member(((storage.foldername(name))[1])::uuid));
CREATE POLICY vouchers_member_write ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'vouchers' AND public.is_org_member(((storage.foldername(name))[1])::uuid));
CREATE POLICY raffle_images_member_write ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'raffle-images' AND public.is_org_member(((storage.foldername(name))[1])::uuid));
CREATE POLICY raffle_images_member_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'raffle-images' AND public.is_org_member(((storage.foldername(name))[1])::uuid))
  WITH CHECK (bucket_id = 'raffle-images' AND public.is_org_member(((storage.foldername(name))[1])::uuid));
CREATE POLICY raffle_images_member_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'raffle-images' AND public.is_org_member(((storage.foldername(name))[1])::uuid));

-- 5. Organizers could read every user's profile.
ALTER POLICY profiles_select_own ON public.profiles USING (id = auth.uid());
