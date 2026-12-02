-- The retry command accepts identity and the expected latest attempt only. The input digest is
-- read from that attempt so a caller cannot substitute different work under a retry command.
revoke all on function api.request_retry(uuid, bigint, uuid, uuid, integer, text)
  from public, anon, authenticated, service_role;

create function api.request_retry(
  p_account_id uuid,
  p_epoch bigint,
  p_command_id uuid,
  p_job_id uuid,
  p_expected_number integer
)
returns api.retry_request
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result api.retry_request;
  v_project_id uuid;
  v_digest text;
  v_command jobs.commands;
  v_latest jobs.attempts;
  v_attempt jobs.attempts;
begin
  if p_account_id is null or p_epoch is null or p_epoch < 1
     or p_command_id is null or p_job_id is null
     or p_expected_number is null or p_expected_number < 1 then
    raise exception 'invalid argument' using errcode = '22023';
  end if;

  begin
    perform identity.assert_operation_authority(p_account_id, p_epoch);
  exception when sqlstate 'N3010' then
    v_result.outcome := 'denied';
    return v_result;
  end;

  -- Serialize one command ID per Account before checking the subject or locking its Job.
  perform pg_advisory_xact_lock(hashtextextended(
    'nova3d:jobs-command:' || p_account_id::text || ':' || p_command_id::text, 0
  ));

  select j.project_id into v_project_id
    from jobs.jobs j
   where j.id = p_job_id and j.account_id = p_account_id;
  if not found or not jobs.hold_project(p_account_id, v_project_id) then
    v_result.outcome := 'unavailable';
    return v_result;
  end if;

  -- Retrying and reconciling one Job cannot race each other.
  perform pg_advisory_xact_lock(hashtextextended('nova3d:job:' || p_job_id::text, 0));

  -- The command identity is the Account/command key plus the Job and expected attempt.
  v_digest := jobs.command_digest(
    'request_retry', array[p_job_id::text, p_expected_number::text]
  );
  select * into v_command
    from jobs.commands c
   where c.account_id = p_account_id and c.command_id = p_command_id;
  if v_command.command_id is not null then
    if v_command.digest <> v_digest or v_command.kind <> 'request_retry' then
      v_result.outcome := 'reused';
      return v_result;
    end if;

    select * into v_attempt
      from jobs.attempts a
     where a.id = v_command.subject_id;
    v_result.outcome := 'replayed';
    v_result.job_id := v_attempt.job_id;
    v_result.attempt_id := v_attempt.id;
    v_result.attempt_number := v_attempt.number;
    v_result.state := v_attempt.state;
    v_result.stage := v_attempt.stage;
    v_result.reason := jobs.derived_reason(
      v_attempt.job_id, v_attempt.number, v_attempt.state, v_attempt.reason
    );
    return v_result;
  end if;

  select * into v_latest
    from jobs.attempts a
   where a.job_id = p_job_id
   order by a.number desc
   limit 1;

  v_result.job_id := p_job_id;
  v_result.attempt_id := v_latest.id;
  v_result.attempt_number := v_latest.number;
  v_result.state := v_latest.state;
  v_result.stage := v_latest.stage;
  v_result.reason := jobs.derived_reason(
    v_latest.job_id, v_latest.number, v_latest.state, v_latest.reason
  );
  if v_latest.number <> p_expected_number then
    v_result.outcome := 'stale';
    return v_result;
  end if;
  if v_latest.state <> 'failed' then
    v_result.outcome := 'not_retryable';
    return v_result;
  end if;

  insert into jobs.attempts (
    account_id, job_id, number, previous_attempt_id, input_digest, state, stage
  ) values (
    p_account_id, p_job_id, v_latest.number + 1, v_latest.id,
    v_latest.input_digest, 'waiting', 'retry'
  ) returning * into v_attempt;
  perform jobs.record_command(
    p_account_id, p_command_id, 'request_retry', v_digest, v_attempt.id
  );

  v_result.outcome := 'created';
  v_result.attempt_id := v_attempt.id;
  v_result.attempt_number := v_attempt.number;
  v_result.state := v_attempt.state;
  v_result.stage := v_attempt.stage;
  v_result.reason := jobs.derived_reason(
    v_attempt.job_id, v_attempt.number, v_attempt.state, v_attempt.reason
  );
  return v_result;
end;
$$;

comment on function api.request_retry(uuid, bigint, uuid, uuid, integer) is
  'Creates one waiting retry from the exact latest failed attempt, copying its stored input digest; the caller supplies no digest. The Account/command identity is bound to the Job and expected attempt. Replays return the recorded attempt; a reused command, stale attempt, nonfailed attempt, denied Account and unavailable Project do not create a retry. This RPC does not publish or start work.';

revoke all on function api.request_retry(uuid, bigint, uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function api.request_retry(uuid, bigint, uuid, uuid, integer) to service_role;

-- Keep the health preflight aligned with the only callable retry signature.
do $$
declare
  v_preflight text;
  v_legacy_signature constant text := 'api.request_retry(uuid,bigint,uuid,uuid,integer,text)';
begin
  select pg_get_functiondef('api.preflight()'::regprocedure) into v_preflight;
  if position(v_legacy_signature in v_preflight) = 0 then
    raise exception 'api.preflight does not contain the expected legacy retry signature';
  end if;
  v_preflight := replace(
    v_preflight,
    v_legacy_signature,
    'api.request_retry(uuid,bigint,uuid,uuid,integer)'
  );
  execute v_preflight;
end;
$$;

notify pgrst, 'reload schema';
