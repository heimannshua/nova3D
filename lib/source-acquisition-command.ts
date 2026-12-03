/** The client-supplied choices that identify one confirmed source-acquisition request. */
export type SourceAcquisitionCommand = {
  commandId: string;
  confirmedRequestId: string;
  projectId: string;
  packageId: string;
  payment: 'free' | 'paid';
  freshness: 'reuse' | 'fresh';
};

const commandFields = new Set([
  'commandId',
  'confirmedRequestId',
  'projectId',
  'packageId',
  'payment',
  'freshness',
]);

function isNonblankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Parses the deliberately small client command. Registration is supplied by the caller so this
 * module does not own or infer a package registry. Anything outside the declared fields fails
 * closed, including authority, permission, source, provider, edition, or rights data.
 */
export function parseSourceAcquisitionCommand(
  value: unknown,
  registeredPackageIds: readonly string[],
): SourceAcquisitionCommand | null {
  try {
    if (!Array.isArray(registeredPackageIds) || !registeredPackageIds.every(isNonblankString)) return null;
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;

    const keys = Reflect.ownKeys(value);
    if (keys.length !== commandFields.size || keys.some((key) => typeof key !== 'string' || !commandFields.has(key))) return null;

    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const key of commandFields) {
      const descriptor = descriptors[key];
      if (!descriptor || !descriptor.enumerable || !('value' in descriptor)) return null;
    }

    const input = value as Record<string, unknown>;
    const {commandId, confirmedRequestId, projectId, packageId, payment, freshness} = input;
    if (!isNonblankString(commandId) || !isNonblankString(confirmedRequestId) || !isNonblankString(projectId) || !isNonblankString(packageId)) return null;
    if (!registeredPackageIds.includes(packageId)) return null;
    if (payment !== 'free' && payment !== 'paid') return null;
    if (freshness !== 'reuse' && freshness !== 'fresh') return null;

    return {commandId, confirmedRequestId, projectId, packageId, payment, freshness};
  } catch {
    return null;
  }
}
