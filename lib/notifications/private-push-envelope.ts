/** Categories permitted in the generic private phone-push envelope. */
export const privatePushCategories = ['research', 'generation', 'validation', 'export'] as const;

export type PrivatePushCategory = (typeof privatePushCategories)[number];

/** A committed notification event plus producer-only fields that must not enter the push payload. */
export type PrivatePushEnvelopeInput = {
  committed: boolean;
  enabled: boolean;
  category: string;
  reference: string;
  [key: string]: unknown;
};

/** The complete push payload: an opaque event reference and its generic category only. */
export type PrivatePushEnvelope = {
  reference: string;
  category: PrivatePushCategory;
};

/** Project trusted event data to the strict push allowlist, or reject it. */
export function projectPrivatePushEnvelope(event: PrivatePushEnvelopeInput): PrivatePushEnvelope | null {
  if (event.committed !== true || event.enabled !== true) return null;
  if (!privatePushCategories.includes(event.category as PrivatePushCategory)) return null;
  if (typeof event.reference !== 'string' || event.reference.trim().length === 0) return null;

  return {
    reference: event.reference,
    category: event.category as PrivatePushCategory,
  };
}
