import { useId } from 'react';

import type { ModelInspectionRecord } from '@/lib/model-inspection/record';

type SemanticModelViewerProps = {
  record: ModelInspectionRecord;
};

function Identifier({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd><bdi dir="auto">{value}</bdi></dd>
    </div>
  );
}

/** Presents the exact inspection identity supplied by the caller as preview-only data. */
export function SemanticModelViewer({ record }: SemanticModelViewerProps) {
  const titleId = useId();

  return (
    <section className="semantic-model-viewer" aria-labelledby={titleId}>
      <h2 id={titleId}>Semantic model preview</h2>
      <p role="status" aria-label="Model preview qualification">
        Preview only. Not qualified for manufacturing or export.
      </p>
      {record.status === 'recorded' ? (
        <dl>
          <Identifier label="Model version" value={record.revisionId} />
          <Identifier label="Digest" value={record.digest} />
          <Identifier label="Feature" value={record.featureId} />
          <Identifier label="Evidence" value={record.evidenceId} />
        </dl>
      ) : (
        <p>Inspection details are unavailable.</p>
      )}
    </section>
  );
}
