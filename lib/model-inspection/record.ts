export type ModelInspectionRecord =
  | {
      status: 'recorded';
      revisionId: string;
      digest: string;
      featureId: string;
      evidenceId: string;
    }
  | { status: 'unavailable' };

export type CreateModelInspectionRecordInput = {
  requestedRevisionId: string;
  /** Revision ids resolved as authorized by the gateway. */
  authorizedRevisionIds: ReadonlySet<string>;
  revision: { id: string; digest: string; deleted: boolean } | null;
  openedRevisionId: string | null;
  navigation: {
    revisionId: string;
    featureId: string;
    evidenceId: string;
  } | null;
};

const unavailable = (): ModelInspectionRecord => ({ status: 'unavailable' });

const hasText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

/**
 * Record inspection only for an authorized, exact revision after it has been
 * opened and one of its features has been navigated to linked evidence.
 * Caller account or manifest metadata is deliberately not part of this input.
 */
export function createModelInspectionRecord(
  input: CreateModelInspectionRecordInput,
): ModelInspectionRecord {
  try {
    if (!input || typeof input !== 'object') return unavailable();

    const {
      requestedRevisionId,
      authorizedRevisionIds,
      revision,
      openedRevisionId,
      navigation,
    } = input;

    if (
      !hasText(requestedRevisionId) ||
      !authorizedRevisionIds ||
      typeof authorizedRevisionIds.has !== 'function' ||
      !revision ||
      typeof revision !== 'object' ||
      revision.deleted !== false ||
      !hasText(revision.id) ||
      revision.id !== requestedRevisionId ||
      !hasText(revision.digest) ||
      !hasText(openedRevisionId) ||
      openedRevisionId !== revision.id ||
      !navigation ||
      typeof navigation !== 'object' ||
      navigation.revisionId !== revision.id ||
      !hasText(navigation.featureId) ||
      !hasText(navigation.evidenceId) ||
      !authorizedRevisionIds.has(revision.id)
    ) {
      return unavailable();
    }

    return {
      status: 'recorded',
      revisionId: revision.id,
      digest: revision.digest,
      featureId: navigation.featureId,
      evidenceId: navigation.evidenceId,
    };
  } catch {
    return unavailable();
  }
}
