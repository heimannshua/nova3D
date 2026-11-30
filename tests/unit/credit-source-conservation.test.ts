import {describe, expect, it} from 'vitest';
import {conservesCreditSplit} from '../../lib/usage/credit-source-conservation';

describe('conservesCreditSplit', () => {
  it('accepts a split that exactly matches the total', () => {
    expect(conservesCreditSplit(BigInt(10), [BigInt(2), BigInt(3), BigInt(5)])).toBe(true);
  });

  it('rejects a split whose debits fall short of the total', () => {
    expect(conservesCreditSplit(BigInt(10), [BigInt(4), BigInt(5)])).toBe(false);
  });

  it('rejects a split whose debits exceed the total', () => {
    expect(conservesCreditSplit(BigInt(10), [BigInt(4), BigInt(7)])).toBe(false);
  });

  it('rejects a negative debit even when the split sums to the total', () => {
    expect(conservesCreditSplit(BigInt(10), [BigInt(12), BigInt(-2)])).toBe(false);
  });

  it('rejects a negative total', () => {
    expect(conservesCreditSplit(BigInt(-1), [BigInt(-1)])).toBe(false);
  });

  it('accepts an empty split only for a zero total', () => {
    expect(conservesCreditSplit(BigInt(0), [])).toBe(true);
    expect(conservesCreditSplit(BigInt(1), [])).toBe(false);
  });

  it('distinguishes exact totals from adjacent integers beyond safe number precision', () => {
    const debits = [BigInt('9007199254740993'), BigInt('9007199254740992')];

    expect(conservesCreditSplit(BigInt('18014398509481985'), debits)).toBe(true);
    expect(conservesCreditSplit(BigInt('18014398509481984'), debits)).toBe(false);
  });
});
