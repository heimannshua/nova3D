import type {ArtifactManifest} from '../packages/contracts/artifact-manifest';

export type WorkerArtifactPublicationContext = Readonly<{
  currentAttemptId: string;
  accountId: string;
  digest: string;
  byteLength: number;
  kind: string;
  producingActivityId: string;
}>;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sha256Pattern = /^[a-f0-9]{64}$/;

function readOwnDataField(value: unknown, field: keyof WorkerArtifactPublicationContext): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;

  const descriptor = Object.getOwnPropertyDescriptor(value, field);
  return descriptor && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined;
}

/**
 * Reports whether an already-validated manifest matches the current immutable
 * publication context. This is an eligibility check only; it performs no writes.
 */
export function isWorkerArtifactPublicationEligible(
  manifest: ArtifactManifest | null | undefined,
  context: WorkerArtifactPublicationContext | null | undefined,
): boolean {
  try {
    if (typeof manifest !== 'object' || manifest === null || context === null || context === undefined) {
      return false;
    }

    const currentAttemptId = readOwnDataField(context, 'currentAttemptId');
    const accountId = readOwnDataField(context, 'accountId');
    const digest = readOwnDataField(context, 'digest');
    const byteLength = readOwnDataField(context, 'byteLength');
    const kind = readOwnDataField(context, 'kind');
    const producingActivityId = readOwnDataField(context, 'producingActivityId');

    if (
      typeof currentAttemptId !== 'string' || !uuidPattern.test(currentAttemptId) ||
      typeof accountId !== 'string' || !uuidPattern.test(accountId) ||
      typeof digest !== 'string' || !sha256Pattern.test(digest) ||
      typeof byteLength !== 'number' || !Number.isSafeInteger(byteLength) || byteLength < 0 ||
      typeof kind !== 'string' || kind.length === 0 ||
      typeof producingActivityId !== 'string' || !uuidPattern.test(producingActivityId)
    ) {
      return false;
    }

    return manifest.producingAttemptId === currentAttemptId &&
      manifest.accountId === accountId &&
      manifest.digest === digest &&
      manifest.byteLength === byteLength &&
      manifest.kind === kind &&
      manifest.producingActivityId === producingActivityId;
  } catch {
    return false;
  }
}
