type PublicationBinding = Readonly<{
  attemptId: string;
  revisionId: string;
}>;

/** Compare an expected publication binding; this does not authorize any write. */
export function matchesPublicationBinding(current: PublicationBinding, proposed: PublicationBinding): boolean {
  return (
    current.attemptId.length > 0 &&
    current.revisionId.length > 0 &&
    proposed.attemptId.length > 0 &&
    proposed.revisionId.length > 0 &&
    current.attemptId === proposed.attemptId &&
    current.revisionId === proposed.revisionId
  );
}
