-- Security fix: any authenticated user could insert themselves into any
-- organization (user_id = auth.uid()) and become a member, gaining full access
-- to that org's data. All membership writes go through server routes using the
-- service role, so clients get no insert/delete on org_members.
DROP POLICY IF EXISTS org_members_insert_owner ON public.org_members;
DROP POLICY IF EXISTS org_members_delete_member ON public.org_members;

-- Remove the memberships created through the hole (Rifas Mora Motors, Dec 31 2026).
DELETE FROM public.org_members
WHERE user_id IN (
  '4ae1e223-b494-4574-8349-643783e87883',
  'e7ce8f38-2787-4e4b-b948-fe4efda7f578'
);
