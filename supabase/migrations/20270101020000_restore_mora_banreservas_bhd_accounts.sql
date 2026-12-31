-- Restore Rifas Mora Motors' Banreservas and BHD accounts overwritten in the Dec 31 incident.
update public.bank_accounts
set account_number = '9607059450',
    holder_name = 'Arlyn Lisbeth Santana Paulino',
    cedula = '402-1938661-8'
where id = '874796f8-1e13-4f0f-9689-a6e67bcb89c9'
  and org_id = '6d20e44c-e559-4383-a5f1-a5e088f9ee82';

update public.bank_accounts
set account_number = '25582850030',
    holder_name = 'Jhan Santana'
where id = 'c58ea93e-b651-4cee-ab72-2cc3e3b6c26c'
  and org_id = '6d20e44c-e559-4383-a5f1-a5e088f9ee82';
