-- Promote remaining admins in multi-member orgs to owner before
-- team/billing endpoints become owner-only (PR #101).
update public.org_members m
set role = 'owner'
from public.organizations o
where m.org_id = o.id
  and o.slug in ('la-llave-rd', 'rifas-mora-motors')
  and m.role = 'admin'
  and m.user_id in (
    'c59468fd-1075-4c32-a675-92bf7745c037', -- crisstinaortiz11@gmail.com (la-llave-rd)
    '74e1c4ec-b384-4970-b25b-61b36d10ac2f'  -- rifasmoramotors@gmail.com (rifas-mora-motors)
  );
