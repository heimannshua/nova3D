export function matchesManualRequestOwner(requestAccountId: string, currentAccountId: string): boolean {
  return requestAccountId !== '' && requestAccountId === currentAccountId;
}
