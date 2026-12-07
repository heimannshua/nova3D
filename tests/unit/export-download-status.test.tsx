import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it} from 'vitest';
import {ExportDownloadStatus} from '@/components/manufacturing-export/export-download-status';
import type {OwnerDownloadState} from '@/lib/manufacturing-export/download-state';

const labels = {
  preparing: 'Preparing your download',
  ready: 'Download ready',
  progress: 'Download progress',
  progressValue: (percent: number) => `Progress: ${percent} percent`,
  expiresAt: (timestamp: number) => `Available until ${timestamp}`,
  failed: 'Download failed',
  unavailable: 'Download unavailable',
};

const render = (state: OwnerDownloadState) =>
  renderToStaticMarkup(<ExportDownloadStatus state={state} labels={labels}/>);

describe('ExportDownloadStatus', () => {
  it('renders preparing with the caller-supplied accessible status label', () => {
    const html = render({status: 'preparing'});

    expect(html).toContain('<p role="status">Preparing your download</p>');
    expect(html).not.toContain('role="progressbar"');
  });

  it('renders ready progress and expiry with accessible, caller-localized text', () => {
    const html = render({status: 'ready', progressPercent: 42, expiresAt: 1_798_761_600_000});

    expect(html).toContain('role="status"');
    expect(html).toContain('Download ready');
    expect(html).toContain('<progress');
    expect(html).toContain('aria-label="Download progress"');
    expect(html).toContain('max="100"');
    expect(html).toContain('value="42"');
    expect(html).toContain('aria-valuetext="Progress: 42 percent"');
    expect(html).toContain('Available until 1798761600000');
  });

  it.each([
    [{status: 'failed'} as const, 'Download failed'],
    [{status: 'unavailable'} as const, 'Download unavailable'],
  ])('renders the %s state with its caller-supplied accessible status label', (state, label) => {
    const html = render(state);

    expect(html).toContain(`<p role="status">${label}</p>`);
    expect(html).not.toContain('role="progressbar"');
  });

  it.each([
    {status: 'preparing'} as const,
    {status: 'ready', progressPercent: 100, expiresAt: 2_000} as const,
    {status: 'failed'} as const,
    {status: 'unavailable'} as const,
  ])('never emits a download link, action, or transfer handle for %s', (state) => {
    const stateWithPrivateFields = {
      ...state,
      accountId: 'private-account-id',
      transferHandle: 'private-transfer-handle',
    } as unknown as OwnerDownloadState;
    const html = render(stateWithPrivateFields);

    expect(html).not.toMatch(/<(?:a|button)\b|href=|download=|private-account-id|private-transfer-handle/i);
  });
});
