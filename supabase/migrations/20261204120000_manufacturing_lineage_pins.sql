-- Story 6.1: immutable persistence for one accepted manufacturing lineage root pin.
-- Identity resolution, authorization, profile lookup, bounds measurement, and slot consumption are owned elsewhere.

create schema if not exists manufacturing;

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
