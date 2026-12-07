import {describe, expect, it} from 'vitest';
import {projectDownloadState} from '@/lib/manufacturing-export/download-state';

describe('projectDownloadState', () => {
  it.each([
    [{status: 'preparing'}, {status: 'preparing'}],
    [{status: 'failed'}, {status: 'failed'}],
    [{status: 'unavailable'}, {status: 'unavailable'}],
    [{status: 'expired'}, {status: 'unavailable'}],
  ])('projects the %s state without extra data', (input, expected) => {
    expect(projectDownloadState(input, 1_000)).toEqual(expected);
  });

  it('projects bounded transfer progress and the expiry for a ready transfer', () => {
    expect(projectDownloadState({
      status: 'ready',
      completedBytes: 25,
      totalBytes: 100,
      expiresAt: 2_000,
    }, 1_000)).toEqual({status: 'ready', progressPercent: 25, expiresAt: 2_000});
  });

  it.each([
    [0, 100, 0],
    [100, 100, 100],
  ])('keeps progress at the %i/%i boundary', (completedBytes, totalBytes, progressPercent) => {
    expect(projectDownloadState({status: 'ready', completedBytes, totalBytes, expiresAt: 2_000}, 1_000))
      .toEqual({status: 'ready', progressPercent, expiresAt: 2_000});
  });

  it.each([999, 1_000])('fails closed when the ready transfer expires at or before now (%i)', (expiresAt) => {
    expect(projectDownloadState({status: 'ready', completedBytes: 50, totalBytes: 100, expiresAt}, 1_000))
      .toEqual({status: 'unavailable'});
  });

  it.each([
    null,
    {},
    {status: 'unknown'},
    {status: 'ready', completedBytes: -1, totalBytes: 100, expiresAt: 2_000},
    {status: 'ready', completedBytes: 101, totalBytes: 100, expiresAt: 2_000},
    {status: 'ready', completedBytes: 1, totalBytes: 0, expiresAt: 2_000},
    {status: 'ready', completedBytes: 1.5, totalBytes: 100, expiresAt: 2_000},
    {status: 'ready', completedBytes: 1, totalBytes: 100, expiresAt: 'tomorrow'},
  ])('fails closed on malformed or unknown input: %j', (input) => {
    expect(projectDownloadState(input, 1_000)).toEqual({status: 'unavailable'});
  });

  it('projects only the owner-visible fields and discards transfer secrets and storage identifiers', () => {
    const projected = projectDownloadState({
      status: 'ready',
      completedBytes: 1,
      totalBytes: 4,
      expiresAt: 2_000,
      handle: 'opaque-transfer-handle',
      credential: 'secret',
      storageKey: 'private/bucket/object',
    }, 1_000);

    expect(projected).toEqual({status: 'ready', progressPercent: 25, expiresAt: 2_000});
    expect(JSON.stringify(projected)).not.toMatch(/opaque-transfer-handle|secret|private\/bucket\/object/);
  });
});
