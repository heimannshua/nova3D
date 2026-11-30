import {describe, expect, it} from 'vitest';
import {
  parseResearchSettings,
  type FreshnessMode,
  type PaymentMode,
} from '@/lib/research-settings';

describe('parseResearchSettings', () => {
  it('parses all four independent combinations and rejects missing or invalid values', () => {
    const combinations: ReadonlyArray<readonly [PaymentMode, FreshnessMode]> = [
      ['free', 'reuse'],
      ['free', 'fresh'],
      ['paid_expansion', 'reuse'],
      ['paid_expansion', 'fresh'],
    ];

    for (const [paymentMode, freshnessMode] of combinations) {
      expect(parseResearchSettings({paymentMode, freshnessMode})).toEqual({
        paymentMode,
        freshnessMode,
      });
    }

    expect(parseResearchSettings({paymentMode: 'free'})).toBeNull();
    expect(parseResearchSettings({freshnessMode: 'reuse'})).toBeNull();
    expect(parseResearchSettings({paymentMode: undefined, freshnessMode: 'reuse'})).toBeNull();
    expect(parseResearchSettings({paymentMode: 'free', freshnessMode: undefined})).toBeNull();

    for (const paymentMode of ['', ' paid_expansion', 'paid_expansion ', 'cached', null, 0, new Blob()]) {
      expect(parseResearchSettings({paymentMode, freshnessMode: 'reuse'})).toBeNull();
    }

    for (const freshnessMode of ['', ' reuse', 'fresh ', 'cached', null, 0, new Blob()]) {
      expect(parseResearchSettings({paymentMode: 'free', freshnessMode})).toBeNull();
    }

    expect(parseResearchSettings(null)).toBeNull();
    expect(parseResearchSettings([])).toBeNull();
    expect(parseResearchSettings('free')).toBeNull();
  });
});
