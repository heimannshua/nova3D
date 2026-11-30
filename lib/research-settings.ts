export type PaymentMode = 'free' | 'paid_expansion';
export type FreshnessMode = 'reuse' | 'fresh';

export type ResearchSettings = Readonly<{
  paymentMode: PaymentMode;
  freshnessMode: FreshnessMode;
}>;

const paymentModes = new Set<string>(['free', 'paid_expansion']);
const freshnessModes = new Set<string>(['reuse', 'fresh']);

export function parseResearchSettings(input: unknown): ResearchSettings | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;

  const settings = input as Record<string, unknown>;
  if (!Object.hasOwn(settings, 'paymentMode') || !Object.hasOwn(settings, 'freshnessMode')) return null;

  const {paymentMode, freshnessMode} = settings;
  if (typeof paymentMode !== 'string' || !paymentModes.has(paymentMode)) return null;
  if (typeof freshnessMode !== 'string' || !freshnessModes.has(freshnessMode)) return null;

  return {paymentMode: paymentMode as PaymentMode, freshnessMode: freshnessMode as FreshnessMode};
}
