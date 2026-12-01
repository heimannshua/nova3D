export type AvailablePaidCreditLot = {
  lotId: string;
  creationOrder: bigint;
  availableMicrodollars: bigint;
};

export type PaidLotDebit = {
  lotId: string;
  microdollars: bigint;
};

export type ReservationCreditAllocation = {
  allowanceMicrodollars: bigint;
  paidLotDebits: readonly PaidLotDebit[];
};

/**
 * Splits a reservation across monthly allowance first, then available paid
 * credit lots in immutable creation order. Returns null when the total funds
 * cannot cover the request.
 */
export function allocateReservationCredit(
  totalMicrodollars: bigint,
  allowanceAvailableMicrodollars: bigint,
  paidLots: readonly AvailablePaidCreditLot[],
): ReservationCreditAllocation | null {
  if (typeof totalMicrodollars !== 'bigint' || totalMicrodollars < BigInt(0)) {
    throw new TypeError('totalMicrodollars must be a nonnegative bigint');
  }
  if (typeof allowanceAvailableMicrodollars !== 'bigint' || allowanceAvailableMicrodollars < BigInt(0)) {
    throw new TypeError('allowanceAvailableMicrodollars must be a nonnegative bigint');
  }
  if (!Array.isArray(paidLots)) {
    throw new TypeError('paidLots must be an array');
  }

  const lotIds = new Set<string>();
  for (const lot of paidLots) {
    if (lot === null || typeof lot !== 'object') {
      throw new TypeError('each paid lot must be an object');
    }
    if (typeof lot.lotId !== 'string' || lot.lotId.length === 0) {
      throw new TypeError('each paid lot must have a nonempty lotId');
    }
    if (lotIds.has(lot.lotId)) {
      throw new TypeError('paid lot IDs must be unique');
    }
    lotIds.add(lot.lotId);
    if (typeof lot.creationOrder !== 'bigint' || lot.creationOrder < BigInt(0)) {
      throw new TypeError('each paid lot creationOrder must be a nonnegative bigint');
    }
    if (typeof lot.availableMicrodollars !== 'bigint' || lot.availableMicrodollars < BigInt(0)) {
      throw new TypeError('each paid lot availableMicrodollars must be a nonnegative bigint');
    }
  }

  const orderedLots = [...paidLots].sort((left, right) => {
    if (left.creationOrder < right.creationOrder) return -1;
    if (left.creationOrder > right.creationOrder) return 1;
    if (left.lotId < right.lotId) return -1;
    if (left.lotId > right.lotId) return 1;
    return 0;
  });

  const allowanceMicrodollars =
    totalMicrodollars < allowanceAvailableMicrodollars
      ? totalMicrodollars
      : allowanceAvailableMicrodollars;
  let remainingMicrodollars = totalMicrodollars - allowanceMicrodollars;
  const paidLotDebits: PaidLotDebit[] = [];

  for (const lot of orderedLots) {
    if (remainingMicrodollars === BigInt(0)) break;
    const microdollars =
      remainingMicrodollars < lot.availableMicrodollars
        ? remainingMicrodollars
        : lot.availableMicrodollars;
    if (microdollars > BigInt(0)) paidLotDebits.push({lotId: lot.lotId, microdollars});
    remainingMicrodollars -= microdollars;
  }

  if (remainingMicrodollars > BigInt(0)) return null;
  return {allowanceMicrodollars, paidLotDebits};
}
