/** Returns whether a captured nonnegative policy epoch still matches the current epoch. */
export function matchesCompletionPolicyEpoch(captured: bigint, current: bigint): boolean {
  return captured >= BigInt(0) && current >= BigInt(0) && captured === current;
}
