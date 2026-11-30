type CheckoutSessionIdentity = {
  sessionId: string;
  livemode: boolean;
};

export function matchesRecordedCheckoutSession(
  recorded: CheckoutSessionIdentity,
  observed: CheckoutSessionIdentity,
): boolean {
  return (
    recorded.sessionId.length > 0 &&
    recorded.sessionId === observed.sessionId &&
    recorded.livemode === observed.livemode
  );
}
