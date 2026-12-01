import {describe, expect, it} from 'vitest';
import {allocateReservationCredit} from '@/lib/usage/reservation-credit-allocation';

const amount = (value: number) => BigInt(value);

describe('allocateReservationCredit', () => {
  it('uses only monthly allowance when it covers the request', () => {
    expect(allocateReservationCredit(amount(7), amount(10), [])).toEqual({
      allowanceMicrodollars: amount(7),
      paidLotDebits: [],
    });
  });

  it('uses monthly allowance first, then paid lots in creation order', () => {
    const lots = [
      {lotId: 'later', creationOrder: amount(3), availableMicrodollars: amount(8)},
      {lotId: 'first', creationOrder: amount(1), availableMicrodollars: amount(4)},
      {lotId: 'middle', creationOrder: amount(2), availableMicrodollars: amount(5)},
    ];

    expect(allocateReservationCredit(amount(12), amount(5), lots)).toEqual({
      allowanceMicrodollars: amount(5),
      paidLotDebits: [
        {lotId: 'first', microdollars: amount(4)},
        {lotId: 'middle', microdollars: amount(3)},
      ],
    });
  });

  it('breaks equal creation-order ties by ascending lot ID code-unit order', () => {
    const lots = [
      {lotId: 'z', creationOrder: amount(4), availableMicrodollars: amount(2)},
      {lotId: 'a', creationOrder: amount(4), availableMicrodollars: amount(3)},
    ];

    expect(allocateReservationCredit(amount(4), amount(0), lots)).toEqual({
      allowanceMicrodollars: amount(0),
      paidLotDebits: [
        {lotId: 'a', microdollars: amount(3)},
        {lotId: 'z', microdollars: amount(1)},
      ],
    });
  });

  it('skips zero and unavailable lots and omits zero debits', () => {
    const lots = [
      {lotId: 'empty', creationOrder: amount(1), availableMicrodollars: amount(0)},
      {lotId: 'funded', creationOrder: amount(2), availableMicrodollars: amount(3)},
      {lotId: 'unused', creationOrder: amount(3), availableMicrodollars: amount(9)},
    ];

    expect(allocateReservationCredit(amount(2), amount(0), lots)).toEqual({
      allowanceMicrodollars: amount(0),
      paidLotDebits: [{lotId: 'funded', microdollars: amount(2)}],
    });
  });

  it('returns null when the total available value is insufficient', () => {
    expect(allocateReservationCredit(amount(6), amount(2), [
      {lotId: 'one', creationOrder: amount(1), availableMicrodollars: amount(3)},
    ])).toBeNull();
  });

  it('returns a zero allocation for a zero request', () => {
    expect(allocateReservationCredit(amount(0), amount(12), [
      {lotId: 'unused', creationOrder: amount(1), availableMicrodollars: amount(8)},
    ])).toEqual({allowanceMicrodollars: amount(0), paidLotDebits: []});
  });

  it('rejects negative values and invalid rows', () => {
    expect(() => allocateReservationCredit(-amount(1), amount(0), [])).toThrow();
    expect(() => allocateReservationCredit(amount(0), -amount(1), [])).toThrow();
    expect(() => allocateReservationCredit(amount(1), amount(0), [
      {lotId: 'negative-order', creationOrder: -amount(1), availableMicrodollars: amount(1)},
    ])).toThrow();
    expect(() => allocateReservationCredit(amount(1), amount(0), [
      {lotId: 'negative-available', creationOrder: amount(0), availableMicrodollars: -amount(1)},
    ])).toThrow();
    expect(() => allocateReservationCredit(amount(1), amount(0), [
      {lotId: '', creationOrder: amount(0), availableMicrodollars: amount(1)},
    ])).toThrow();
  });

  it('rejects duplicate lot IDs', () => {
    expect(() => allocateReservationCredit(amount(1), amount(0), [
      {lotId: 'same', creationOrder: amount(1), availableMicrodollars: amount(1)},
      {lotId: 'same', creationOrder: amount(2), availableMicrodollars: amount(1)},
    ])).toThrow();
  });

  it('does not mutate paid lots or their ordering', () => {
    const lots = [
      {lotId: 'later', creationOrder: amount(2), availableMicrodollars: amount(4)},
      {lotId: 'earlier', creationOrder: amount(1), availableMicrodollars: amount(4)},
    ];
    const original = structuredClone(lots);

    allocateReservationCredit(amount(5), amount(1), lots);

    expect(lots).toEqual(original);
  });
});
