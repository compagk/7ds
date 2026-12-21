-- Trigger functions run only as triggers; nobody needs to call them through the API.
-- Postgres checks EXECUTE on a trigger function only when the trigger is created, so
-- revoking it here does not stop the triggers. Safe to run again; run it after the
-- other migrations (they re-grant every function to signed-in users).
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
