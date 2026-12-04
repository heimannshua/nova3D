-- Story 6.1: immutable persistence for one accepted manufacturing lineage root pin.
-- Identity resolution, authorization, profile lookup, bounds measurement, and slot consumption are owned elsewhere.

create schema if not exists manufacturing;
create schema if not exists api;

create table manufacturing.lineage_root_pins (
  project_id text not null check (length(btrim(project_id)) > 0),
  lineage_id text not null check (length(btrim(lineage_id)) > 0),
  root_model_version_id text not null check (length(btrim(root_model_version_id)) > 0),
  profile_snapshot jsonb not null check (jsonb_typeof(profile_snapshot) = 'object'),
  fit_result jsonb not null check (
    jsonb_typeof(fit_result) = 'object'
    and fit_result ->> 'kind' = 'scale'
    and jsonb_typeof(fit_result -> 'numerator') = 'string'
    and jsonb_typeof(fit_result -> 'denominator') = 'string'
  ),
  model_bounds jsonb not null check (
    jsonb_typeof(model_bounds) = 'object'
    and jsonb_typeof(model_bounds -> 'bounds') = 'object'
    and length(btrim(coalesce(model_bounds ->> 'manifestId', ''))) > 0
    and model_bounds ->> 'modelVersionId' = root_model_version_id
  ),
  full_regeneration_slot_id text not null check (length(btrim(full_regeneration_slot_id)) > 0),
  created_at timestamptz not null default now(),
  constraint lineage_root_pins_project_lineage_key primary key (project_id, lineage_id),
  constraint lineage_root_pins_project_root_key unique (project_id, root_model_version_id),
  constraint lineage_root_pins_project_slot_key unique (project_id, full_regeneration_slot_id),
  constraint lineage_root_pins_profile_identity_check check (
    root_model_version_id = profile_snapshot ->> 'modelVersionId'
    and profile_snapshot ->> 'manifestDigest' = model_bounds ->> 'manifestDigest'
  )
);

comment on table manufacturing.lineage_root_pins is
  'Immutable resolved profile, fit, exact ModelBounds identity, and full-regeneration slot for one Project lineage root.';
comment on column manufacturing.lineage_root_pins.model_bounds is
  'Exact schema-1 ModelBounds snapshot, including its modelVersionId, manifestId, and manifestDigest identity.';

alter table manufacturing.lineage_root_pins enable row level security;
revoke all on manufacturing.lineage_root_pins from public, anon, authenticated, service_role;
grant usage on schema manufacturing to service_role;
grant usage on schema api to service_role;

create function api.persist_manufacturing_lineage_root_pin(
  p_project_id text,
  p_lineage_id text,
  p_root_model_version_id text,
  p_profile_snapshot jsonb,
  p_fit_result jsonb,
  p_model_bounds jsonb,
  p_full_regeneration_slot_id text
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted boolean := false;
  existing manufacturing.lineage_root_pins%rowtype;
begin
  if nullif(pg_catalog.btrim(p_project_id), '') is null
    or nullif(pg_catalog.btrim(p_lineage_id), '') is null
    or nullif(pg_catalog.btrim(p_root_model_version_id), '') is null
    or nullif(pg_catalog.btrim(p_full_regeneration_slot_id), '') is null
    or pg_catalog.jsonb_typeof(p_profile_snapshot) is distinct from 'object'
    or pg_catalog.jsonb_typeof(p_fit_result) is distinct from 'object'
    or pg_catalog.jsonb_typeof(p_model_bounds) is distinct from 'object'
    or pg_catalog.jsonb_typeof(p_model_bounds -> 'bounds') is distinct from 'object'
    or p_profile_snapshot ->> 'modelVersionId' is distinct from p_root_model_version_id
    or nullif(pg_catalog.btrim(p_profile_snapshot ->> 'manifestDigest'), '') is null
    or p_profile_snapshot ->> 'manifestDigest' is distinct from p_model_bounds ->> 'manifestDigest'
    or p_fit_result ->> 'kind' is distinct from 'scale'
    or pg_catalog.jsonb_typeof(p_fit_result -> 'numerator') is distinct from 'string'
    or pg_catalog.jsonb_typeof(p_fit_result -> 'denominator') is distinct from 'string'
    or p_model_bounds ->> 'modelVersionId' is distinct from p_root_model_version_id
    or nullif(pg_catalog.btrim(p_model_bounds ->> 'manifestId'), '') is null
    or nullif(pg_catalog.btrim(p_model_bounds ->> 'manifestDigest'), '') is null
  then
    raise exception 'invalid_lineage_root_pin' using errcode = '22023';
  end if;

  insert into manufacturing.lineage_root_pins
    (project_id, lineage_id, root_model_version_id, profile_snapshot, fit_result, model_bounds, full_regeneration_slot_id)
  values
    (p_project_id, p_lineage_id, p_root_model_version_id, p_profile_snapshot, p_fit_result, p_model_bounds, p_full_regeneration_slot_id)
  on conflict do nothing
  returning true into inserted;

  if inserted then
    return 'created';
  end if;

  select * into existing
  from manufacturing.lineage_root_pins
  where project_id = p_project_id and lineage_id = p_lineage_id;

  if found
    and existing.root_model_version_id = p_root_model_version_id
    and existing.profile_snapshot = p_profile_snapshot
    and existing.fit_result = p_fit_result
    and existing.model_bounds = p_model_bounds
    and existing.full_regeneration_slot_id = p_full_regeneration_slot_id
  then
    return 'replayed';
  end if;

  return 'conflict';
end;
$$;

alter function api.persist_manufacturing_lineage_root_pin(text, text, text, jsonb, jsonb, jsonb, text)
  owner to postgres;
revoke all on function api.persist_manufacturing_lineage_root_pin(text, text, text, jsonb, jsonb, jsonb, text)
  from public, anon, authenticated;
grant execute on function api.persist_manufacturing_lineage_root_pin(text, text, text, jsonb, jsonb, jsonb, text)
  to service_role;

create function manufacturing.refuse_lineage_root_pin_change() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'manufacturing.lineage_root_pins is append-only' using errcode = '55000';
end;
$$;

create trigger lineage_root_pins_no_update_delete
  before update or delete on manufacturing.lineage_root_pins
  for each row execute function manufacturing.refuse_lineage_root_pin_change();
create trigger lineage_root_pins_no_truncate
  before truncate on manufacturing.lineage_root_pins
  for each statement execute function manufacturing.refuse_lineage_root_pin_change();
