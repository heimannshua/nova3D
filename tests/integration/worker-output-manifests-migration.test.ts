import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';

const migration = readFileSync(
  new URL('../../supabase/migrations/20261112210000_worker_output_manifests.sql', import.meta.url),
  'utf8',
);

describe('worker output manifest migration', () => {
  it('stores the contract identity fields and canonical child references', () => {
    expect(migration).toMatch(/id\s+uuid\s+primary key/i);
    expect(migration).toMatch(/producing_activity_id\s+uuid\s+not null/i);
    expect(migration).toMatch(/producing_attempt_id\s+uuid\s+not null/i);
    expect(migration).toMatch(/child_refs\s+jsonb\s+not null/i);
    expect(migration).toMatch(/jsonb_typeof\(child_refs\)\s*=\s*'array'/i);
    expect(migration).toMatch(/@\.keyvalue\(\)\.size\(\)\s*!=\s*1/i);
    expect(migration).toMatch(/@\.id\.type\(\)\s*!=\s*"string"/i);
    expect(migration).toMatch(/@\.id\s+like_regex\s+"\^\[0-9a-f\]/i);
  });

  it('constrains each producing attempt to its owning account', () => {
    expect(migration).toMatch(/constraint\s+worker_output_manifests_attempt_account_fk\s+foreign key\s*\(producing_attempt_id,\s*account_id\)\s+references\s+jobs\.attempts\s*\(id,\s*account_id\)\s+on delete restrict/i);
    expect(migration).toMatch(/id\s+uuid\s+primary key/i);
  });

  it('checks digest, byte length, artifact kind and canonical version', () => {
    expect(migration).toMatch(/digest\s+text\s+not null\s+check\s*\(digest\s*~\s*'\^\[0-9a-f\]\{64\}\$'\)/i);
    expect(migration).toMatch(/byte_length\s+bigint\s+not null\s+check\s*\(byte_length\s+between\s+0\s+and\s+9007199254740991\)/i);
    expect(migration).toMatch(/kind\s+text\s+not null\s+check\s*\(length\(btrim\(kind\)\)\s*>\s*0\)/i);
    expect(migration).toMatch(/serialization_version\s+smallint\s+not null\s+check\s*\(serialization_version\s*=\s*1\)/i);
  });

  it('rejects update, delete and truncate operations', () => {
    expect(migration).toMatch(/before\s+update\s+or\s+delete\s+on\s+artifacts\.worker_output_manifests\s+for each row execute function artifacts\.refuse_change\(\)/i);
    expect(migration).toMatch(/before\s+truncate\s+on\s+artifacts\.worker_output_manifests\s+for each statement execute function artifacts\.refuse_change\(\)/i);
  });
});
