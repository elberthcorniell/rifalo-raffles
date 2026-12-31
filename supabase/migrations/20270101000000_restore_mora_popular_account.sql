-- Restore Rifas Mora Motors' Banco Popular account overwritten in the Dec 31 incident.
update public.bank_accounts
set account_number = '838198075',
    holder_name = ''
where id = '2710e6d9-3bb5-467a-a134-9e475474a69c'
  and org_id = '6d20e44c-e559-4383-a5f1-a5e088f9ee82';
