create schema if not exists notifications;

revoke all on schema notifications from public, anon, authenticated, service_role;

alter default privileges for role postgres in schema notifications
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema notifications
  revoke all on functions from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema notifications
  revoke all on sequences from public, anon, authenticated, service_role;

create table notifications.job_notification_events (
  source_event_id text primary key,
  recipient_account_id uuid not null,
  project_id uuid not null,
  notification_kind text not null check (notification_kind in ('job.completed', 'job.failed')),
  created_at timestamptz not null default transaction_timestamp(),
  read_at timestamptz,
  constraint job_notification_events_project_fkey
    foreign key (project_id, recipient_account_id)
    references projects.projects (id, account_id) on delete restrict
);

alter table notifications.job_notification_events enable row level security;

create index job_notification_events_recipient_created_idx
  on notifications.job_notification_events
    (recipient_account_id, created_at desc, source_event_id desc);

create function notifications.refuse_event_mutation() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'notification events are immutable' using errcode = '55000';
end;
$$;

create trigger job_notification_events_no_update
  before update or delete on notifications.job_notification_events
  for each row execute function notifications.refuse_event_mutation();
create trigger job_notification_events_no_truncate
  before truncate on notifications.job_notification_events
  for each statement execute function notifications.refuse_event_mutation();

create function notifications.persist_job_notification_event(p_attempt_id uuid) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt record;
  v_kind text;
  v_existing notifications.job_notification_events;
  v_inserted_id text;
begin
  if p_attempt_id is null then
    raise exception 'invalid attempt' using errcode = '22023';
  end if;

  select a.id, a.state, a.account_id, j.project_id
    into v_attempt
    from jobs.attempts a
    join jobs.jobs j on j.id = a.job_id and j.account_id = a.account_id
   where a.id = p_attempt_id
   for share of a, j;

  if not found or v_attempt.state not in ('completed', 'failed') then
    raise exception 'missing or nonterminal attempt' using errcode = '22023';
  end if;

  v_kind := case v_attempt.state
    when 'completed' then 'job.completed'
    when 'failed' then 'job.failed'
  end;

  insert into notifications.job_notification_events
    (source_event_id, recipient_account_id, project_id, notification_kind)
  values
    (v_attempt.id::text, v_attempt.account_id, v_attempt.project_id, v_kind)
  on conflict (source_event_id) do nothing
  returning source_event_id into v_inserted_id;

  if v_inserted_id is not null then
    return 'created';
  end if;

  select e.* into v_existing
    from notifications.job_notification_events e
   where e.source_event_id = v_attempt.id::text;

  if not found
     or v_existing.recipient_account_id is distinct from v_attempt.account_id
     or v_existing.project_id is distinct from v_attempt.project_id
     or v_existing.notification_kind is distinct from v_kind then
    raise exception 'notification event identity was reused with conflicting values'
      using errcode = '23505';
  end if;

  return 'replayed';
end;
$$;

create function notifications.capture_terminal_job_notification_event() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.state in ('completed', 'failed')
     and old.state not in ('completed', 'failed', 'cancelled') then
    perform notifications.persist_job_notification_event(new.id);
  end if;
  return new;
end;
$$;

create trigger attempts_capture_terminal_notification
  after update of state on jobs.attempts
  for each row execute function notifications.capture_terminal_job_notification_event();

create function api.record_job_notification_event(p_attempt_id uuid) returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  return notifications.persist_job_notification_event(p_attempt_id);
end;
$$;

create function api.read_job_notification_history(
  p_recipient_account_id uuid,
  p_epoch bigint,
  p_limit integer,
  p_cursor text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cursor jsonb;
  v_cursor_created_at timestamptz;
  v_cursor_source_event_id text;
begin
  if p_recipient_account_id is null or p_epoch is null or p_epoch < 1
     or p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'invalid notification history arguments' using errcode = '22023';
  end if;

  begin
    perform identity.assert_operation_authority(p_recipient_account_id, p_epoch);
  exception when sqlstate 'N3010' then
    return jsonb_build_object('status', 'unavailable');
  end;

  if p_cursor is not null then
    if p_cursor = '' or p_cursor !~ '^[A-Za-z0-9_-]+$' then
      raise exception 'invalid notification history cursor' using errcode = '22023';
    end if;

    begin
      v_cursor := convert_from(
        decode(
          rpad(translate(p_cursor, '-_', '+/'), ((length(p_cursor) + 3) / 4) * 4, '='),
          'base64'
        ),
        'UTF8'
      )::jsonb;

      if jsonb_typeof(v_cursor) <> 'object'
         or (select count(*) from jsonb_object_keys(v_cursor)) <> 3
         or not (v_cursor ? 'version')
         or not (v_cursor ? 'createdAt')
         or not (v_cursor ? 'sourceEventId')
         or v_cursor->>'version' <> '1'
         or jsonb_typeof(v_cursor->'createdAt') <> 'string'
         or coalesce(v_cursor->>'createdAt', '') = ''
         or jsonb_typeof(v_cursor->'sourceEventId') <> 'string'
         or coalesce(v_cursor->>'sourceEventId', '') = '' then
        raise exception 'invalid notification history cursor' using errcode = '22023';
      end if;

      v_cursor_created_at := (v_cursor->>'createdAt')::timestamptz;
      v_cursor_source_event_id := v_cursor->>'sourceEventId';
    exception when sqlstate '22023' then
      raise;
    when others then
      raise exception 'invalid notification history cursor' using errcode = '22023';
    end;
  end if;

  return (
    select jsonb_build_object(
      'status', 'available',
      'entries', coalesce(
        jsonb_agg(
          jsonb_build_object(
            'notificationId', page.source_event_id,
            'notificationKind', page.notification_kind,
            'target', jsonb_build_object('kind', 'project', 'projectId', page.project_id),
            'createdAt', page.created_at_text,
            'readAt', page.read_at,
            'cursor', page.cursor
          ) order by page.created_at desc, page.source_event_id desc
        ),
        '[]'::jsonb
      )
    )
    from (
      select
        e.source_event_id,
        e.notification_kind,
        e.project_id,
        e.created_at,
        to_char(e.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at_text,
        e.read_at,
        rtrim(
          translate(
            replace(
              encode(
                convert_to(
                  jsonb_build_object(
                    'version', 1,
                    'createdAt', to_char(e.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
                    'sourceEventId', e.source_event_id
                  )::text,
                  'UTF8'
                ),
                'base64'
              ),
              E'\n',
              ''
            ),
            '+/',
            '-_'
          ),
          '='
        ) as cursor
      from notifications.job_notification_events e
      where e.recipient_account_id = p_recipient_account_id
        and (
          p_cursor is null
          or (e.created_at, e.source_event_id) < (v_cursor_created_at, v_cursor_source_event_id)
        )
      order by e.created_at desc, e.source_event_id desc
      limit p_limit
    ) page
  );
end;
$$;

revoke all on notifications.job_notification_events from public, anon, authenticated, service_role;
revoke all on function notifications.refuse_event_mutation() from public, anon, authenticated, service_role;
revoke all on function notifications.persist_job_notification_event(uuid) from public, anon, authenticated, service_role;
revoke all on function notifications.capture_terminal_job_notification_event() from public, anon, authenticated, service_role;
revoke all on function api.record_job_notification_event(uuid) from public, anon, authenticated, service_role;
revoke all on function api.read_job_notification_history(uuid, bigint, integer, text) from public, anon, authenticated, service_role;

grant execute on function api.record_job_notification_event(uuid) to service_role;
grant execute on function api.read_job_notification_history(uuid, bigint, integer, text) to service_role;

comment on table notifications.job_notification_events is
  'Immutable, payload-free record of a terminal Job attempt notification; identity and target are derived from persisted Job records.';
comment on function api.record_job_notification_event(uuid) is
  'Persist or replay the event for a terminal attempt using its stored Job, Account and Project identity; created | replayed, conflict 23505, invalid or nonterminal 22023.';
comment on function api.read_job_notification_history(uuid, bigint, integer, text) is
  'Read a recipient-scoped, keyset-paginated notification history; returns available entries in the 79c.5 shape or unavailable for unknown/inaccessible authority.';
