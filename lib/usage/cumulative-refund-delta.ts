/** Returns the additional refund credit to account for, in microdollars. */
export function cumulativeRefundDelta(
  paidAmount: bigint,
  cumulativeRefundedAmount: bigint,
  grantedMicrodollars: bigint,
  previouslyAccountedMicrodollars: bigint,
): bigint {
  const zero = BigInt(0);
  if (paidAmount <= zero) {
    throw new RangeError('Original payment must be positive');
  }
  if (cumulativeRefundedAmount < zero || cumulativeRefundedAmount > paidAmount) {
    throw new RangeError('Cumulative refund must be between zero and the original payment');
  }
  if (grantedMicrodollars < zero || previouslyAccountedMicrodollars < zero) {
    throw new RangeError('Granted and previously accounted credit must be nonnegative');
  }

  const numerator = cumulativeRefundedAmount * grantedMicrodollars;
  const cumulativeMicrodollars = (numerator + paidAmount - BigInt(1)) / paidAmount;
  // Previously accounted credit includes amounts recorded as unrecovered.
  const delta = cumulativeMicrodollars - previouslyAccountedMicrodollars;
  return delta > zero ? delta : zero;
}
