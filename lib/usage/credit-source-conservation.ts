export function conservesCreditSplit(total: bigint, spentBySource: readonly bigint[]): boolean {
  const zero = BigInt(0);
  if (total < zero) {
    return false;
  }

  let spent = zero;
  for (const debit of spentBySource) {
    if (debit < zero) {
      return false;
    }
    spent += debit;
  }

  return spent === total;
}
