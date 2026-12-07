/** The states supplied to the owner-visible export download projection. */
export type DownloadStateInput =
  | {status: 'preparing'}
  | {status: 'ready'; completedBytes: number; totalBytes: number; expiresAt: number}
  | {status: 'failed'}
  | {status: 'unavailable'}
  | {status: 'expired'};

/** Data safe for an owner-facing download status view. */
export type OwnerDownloadState =
  | {status: 'preparing'}
  | {status: 'ready'; progressPercent: number; expiresAt: number}
  | {status: 'failed'}
  | {status: 'unavailable'};

const unavailable: OwnerDownloadState = {status: 'unavailable'};

/**
 * Projects untrusted transfer state into the small owner-visible status shape.
 * Progress is a percentage derived from bounded byte counts; expired, malformed
 * and unknown inputs become unavailable. Extra input fields are never copied.
 */
export function projectDownloadState(input: unknown, now: number): OwnerDownloadState {
  if (!Number.isSafeInteger(now) || now < 0 || typeof input !== 'object' || input === null || Array.isArray(input)) {
    return unavailable;
  }

  const state = input as Record<string, unknown>;
  switch (state.status) {
    case 'preparing':
      return {status: 'preparing'};
    case 'failed':
      return {status: 'failed'};
    case 'unavailable':
    case 'expired':
    default:
      if (state.status !== 'ready') return unavailable;
  }

  const {completedBytes, totalBytes, expiresAt} = state;
  if (
    !Number.isSafeInteger(completedBytes) ||
    !Number.isSafeInteger(totalBytes) ||
    !Number.isSafeInteger(expiresAt) ||
    (completedBytes as number) < 0 ||
    (totalBytes as number) <= 0 ||
    (completedBytes as number) > (totalBytes as number) ||
    (expiresAt as number) <= now
  ) {
    return unavailable;
  }

  const progressPercent = Math.floor((completedBytes as number) / (totalBytes as number) * 100);
  return {status: 'ready', progressPercent, expiresAt: expiresAt as number};
}
