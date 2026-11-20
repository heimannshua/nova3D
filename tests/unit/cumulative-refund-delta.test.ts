import {describe, expect, it} from 'vitest';
import {cumulativeRefundDelta} from '@/lib/usage/cumulative-refund-delta';

const amount = (value: number) => BigInt(value);

describe('cumulativeRefundDelta', () => {
  it('accounts a 3 paid / 10 granted refund sequence as cumulative 4 then 7', () => {
    expect(cumulativeRefundDelta(amount(3), amount(1), amount(10), amount(0))).toBe(amount(4));
    expect(cumulativeRefundDelta(amount(3), amount(2), amount(10), amount(4))).toBe(amount(3));
  });

  it('returns zero for duplicate and older cumulative refund events', () => {
    expect(cumulativeRefundDelta(amount(3), amount(2), amount(10), amount(7))).toBe(amount(0));
    expect(cumulativeRefundDelta(amount(3), amount(1), amount(10), amount(7))).toBe(amount(0));
  });

  it('returns the remaining credit on a full refund', () => {
    expect(cumulativeRefundDelta(amount(3), amount(3), amount(10), amount(7))).toBe(amount(3));
  });

  it('subtracts all previously accounted credit, including unrecovered amounts', () => {
    expect(cumulativeRefundDelta(amount(3), amount(1), amount(10), amount(5))).toBe(amount(0));
    expect(cumulativeRefundDelta(amount(3), amount(2), amount(10), amount(5))).toBe(amount(2));
  });

  it.each([
    ['a zero original payment', amount(0), amount(0), amount(10), amount(0)],
    ['a negative original payment', amount(-1), amount(0), amount(10), amount(0)],
    ['a negative cumulative refund', amount(3), amount(-1), amount(10), amount(0)],
    ['a refund larger than the original payment', amount(3), amount(4), amount(10), amount(0)],
    ['negative granted credit', amount(3), amount(1), amount(-1), amount(0)],
    ['negative previously accounted credit', amount(3), amount(1), amount(10), amount(-1)],
  ])('rejects %s', (_name, paid, refunded, granted, accounted) => {
    expect(() => cumulativeRefundDelta(paid, refunded, granted, accounted)).toThrow(RangeError);
  });
});
