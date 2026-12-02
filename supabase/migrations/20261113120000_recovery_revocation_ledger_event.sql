-- A recovery token was revoked (its row ID, never the token or its hash).
create function lifecycle.queue_recovery_revoked() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  perform lifecycle.append_event(json_build_object('id', v_id, 'type', 'recovery_revoked', 'recovery_id', new.id, 'account_id', new.account_id));
  return null;
end;
$$;

create trigger recovery_tokens_revocation_ledger after update of voided_at on identity.recovery_tokens
  for each row when (old.voided_at is null and new.voided_at is not null)
  execute function lifecycle.queue_recovery_revoked();
