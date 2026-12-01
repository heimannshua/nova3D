import { useId } from 'react';

import type { ModelInspectionRecord } from '@/lib/model-inspection/record';

export type StaticModelFallbackProps = {
  record: ModelInspectionRecord;
  features: ReadonlyArray<{
    id: string;
    label: string;
    evidence: ReadonlyArray<{ id: string; label: string }>;
    dimensions: ReadonlyArray<{ id: string; label: string; value: string }>;
  }>;
};

export function StaticModelFallback({
  record,
  features,
}: StaticModelFallbackProps) {
  const titleId = `static-model-fallback-title-${useId()}`;

  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId}>Static semantic model details</h2>
      <p>Interactive 3D preview is unavailable. Static model information is shown.</p>

      {record.status === 'recorded' ? (
        <dl aria-label="Inspection record">
          <div>
            <dt>Version ID</dt>
            <dd>{record.revisionId}</dd>
          </div>
          <div>
            <dt>Version digest</dt>
            <dd>{record.digest}</dd>
          </div>
          <div>
            <dt>Feature ID</dt>
            <dd>{record.featureId}</dd>
          </div>
          <div>
            <dt>Evidence ID</dt>
            <dd>{record.evidenceId}</dd>
          </div>
        </dl>
      ) : (
        <p>No exact inspection record is available.</p>
      )}

      <h3>Features</h3>
      {features.length > 0 ? (
        <ul aria-label="Features">
          {features.map((feature) => (
            <li key={feature.id} data-feature-id={feature.id}>
              <h4>{feature.label}</h4>
              <p>Feature ID: {feature.id}</p>

              <h5>Evidence</h5>
              {feature.evidence.length > 0 ? (
                <ul aria-label={`${feature.label} evidence`}>
                  {feature.evidence.map((evidence) => (
                    <li key={evidence.id} data-evidence-id={evidence.id}>
                      {evidence.label} (ID: {evidence.id})
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No evidence listed.</p>
              )}

              <h5>Dimensions</h5>
              {feature.dimensions.length > 0 ? (
                <dl aria-label={`${feature.label} dimensions`}>
                  {feature.dimensions.map((dimension) => (
                    <div key={dimension.id} data-dimension-id={dimension.id}>
                      <dt>{dimension.label} (ID: {dimension.id})</dt>
                      <dd>{dimension.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p>No dimensions listed.</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>No features listed.</p>
      )}
    </section>
  );
}
