type DisputeChargeIdentity = Readonly<{
  chargeId: string;
  livemode: boolean;
}>;

/**
 * Checks a verified observed charge against its authoritative recorded mapping.
 * Both IDs must be non-empty and match exactly, and the live/test modes must agree.
 */
export function matchesRecordedDisputeCharge(
  recorded: DisputeChargeIdentity,
  observed: DisputeChargeIdentity,
): boolean {
  return recorded.chargeId.length > 0 &&
    recorded.chargeId === observed.chargeId &&
    recorded.livemode === observed.livemode;
}
