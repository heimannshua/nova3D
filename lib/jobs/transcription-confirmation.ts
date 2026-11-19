type TranscriptionConfirmationIdentity = Readonly<{
  operationId: string;
  proposalRevisionId: string;
}>;

export function matchesTranscriptionConfirmation(
  proposal: TranscriptionConfirmationIdentity,
  confirmation: TranscriptionConfirmationIdentity,
): boolean {
  return (
    typeof proposal.operationId === "string" &&
    proposal.operationId.length > 0 &&
    typeof confirmation.operationId === "string" &&
    confirmation.operationId.length > 0 &&
    typeof proposal.proposalRevisionId === "string" &&
    proposal.proposalRevisionId.length > 0 &&
    typeof confirmation.proposalRevisionId === "string" &&
    confirmation.proposalRevisionId.length > 0 &&
    proposal.operationId === confirmation.operationId &&
    proposal.proposalRevisionId === confirmation.proposalRevisionId
  );
}
