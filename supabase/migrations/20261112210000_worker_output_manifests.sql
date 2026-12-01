-- Story 4.1: immutable worker output manifests.
-- This table records provenance and integrity metadata only. It grants no access to the
-- referenced artifacts and is not part of the file gateway's upload-manifest table.

create table artifacts.worker_output_manifests (
  id uuid primary key,
  account_id uuid not null,
  producing_activity_id uuid not null,
  producing_attempt_id uuid not null,
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  byte_length bigint not null check (byte_length between 0 and 9007199254740991),
  kind text not null check (length(btrim(kind)) > 0),
  serialization_version smallint not null check (serialization_version = 1),
  child_refs jsonb not null check (
    jsonb_typeof(child_refs) = 'array'
    and not jsonb_path_exists(
      child_refs,
      '$[*] ? (@.type() != "object" || @.keyvalue().key != "id" || !exists(@.id) || @.id.type() != "string" || !(@.id like_regex "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"))'
    )
  ),
  constraint worker_output_manifests_attempt_account_fk
    foreign key (producing_attempt_id, account_id)
    references jobs.attempts (id, account_id)
    on delete restrict
);

comment on table artifacts.worker_output_manifests is
  'Immutable worker artifact metadata bound to an account, producing activity and attempt. Child references identify records and grant no access.';

comment on column artifacts.worker_output_manifests.child_refs is
  'Canonical JSON array of child references in the artifact-manifest contract shape.';

alter table artifacts.worker_output_manifests enable row level security;
revoke all on artifacts.worker_output_manifests from public, anon, authenticated, service_role;

create trigger worker_output_manifests_no_change
  before update or delete on artifacts.worker_output_manifests
  for each row execute function artifacts.refuse_change();

create trigger worker_output_manifests_no_truncate
  before truncate on artifacts.worker_output_manifests
  for each statement execute function artifacts.refuse_change();
