import type {OwnerDownloadState} from '@/lib/manufacturing-export/download-state';

export type ExportDownloadStatusLabels = Readonly<{
  preparing: string;
  ready: string;
  progress: string;
  progressValue: (percent: number) => string;
  expiresAt: (timestamp: number) => string;
  failed: string;
  unavailable: string;
}>;

export type ExportDownloadStatusProps = Readonly<{
  state: OwnerDownloadState;
  labels: ExportDownloadStatusLabels;
}>;

/** A prop-only, owner-visible rendering of the already-projected download state. */
export function ExportDownloadStatus({state, labels}: ExportDownloadStatusProps) {
  switch (state.status) {
    case 'preparing':
      return <p role="status">{labels.preparing}</p>;
    case 'ready': {
      const progressValue = labels.progressValue(state.progressPercent);
      return (
        <div role="status">
          <p>{labels.ready}</p>
          <progress
            aria-label={labels.progress}
            aria-valuetext={progressValue}
            max={100}
            value={state.progressPercent}
          />
          <p>{progressValue}</p>
          <p>{labels.expiresAt(state.expiresAt)}</p>
        </div>
      );
    }
    case 'failed':
      return <p role="status">{labels.failed}</p>;
    case 'unavailable':
      return <p role="status">{labels.unavailable}</p>;
  }
}
