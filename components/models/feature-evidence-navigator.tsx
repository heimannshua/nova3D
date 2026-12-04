'use client';

import { useId, useState } from 'react';

import type { ReciprocalEvidenceLinks } from '@/lib/cad/reciprocal-evidence-links';

export type FeatureEvidenceOption = Readonly<{
  id: string;
  label: string;
  state: string;
}>;

export type FeatureEvidenceGeometry = Readonly<{
  id: string;
  label: string;
  value: string;
}>;

export type FeatureEvidenceFeature = Readonly<{
  id: string;
  label: string;
  status: string;
  options: readonly FeatureEvidenceOption[];
  approval: string;
  affectedGeometry: readonly FeatureEvidenceGeometry[];
}>;

export type FeatureEvidenceClaim = Readonly<{
  id: string;
  label: string;
  status: string;
  available: boolean;
  unavailableReason?: string;
}>;

export type FeatureEvidenceSelection = Readonly<{
  kind: 'feature' | 'claim';
  id: string;
}>;

export type FeatureEvidenceNavigatorProps = Readonly<{
  features: readonly FeatureEvidenceFeature[];
  claims: readonly FeatureEvidenceClaim[];
  links: ReciprocalEvidenceLinks;
  initialSelection?: FeatureEvidenceSelection;
}>;

export function getReciprocalEvidenceHighlights(
  kind: FeatureEvidenceSelection['kind'],
  id: string,
  links: ReciprocalEvidenceLinks,
): { featureIds: string[]; claimIds: string[] } {
  if (kind === 'feature') {
    const linked = links.features.find((feature) => feature.featureId === id);
    return {
      featureIds: [id],
      claimIds: linked ? [...linked.claimIds] : [],
    };
  }

  const linked = links.claims.find((claim) => claim.claimId === id);
  return {
    featureIds: linked ? [...linked.featureIds] : [],
    claimIds: [id],
  };
}

export function FeatureEvidenceNavigator({
  features,
  claims,
  links,
  initialSelection,
}: FeatureEvidenceNavigatorProps) {
  const headingId = useId();
  const [selection, setSelection] = useState<FeatureEvidenceSelection | null>(
    initialSelection ?? null,
  );
  const highlights = selection
    ? getReciprocalEvidenceHighlights(selection.kind, selection.id, links)
    : { featureIds: [], claimIds: [] };
  const highlightedFeatures = new Set(highlights.featureIds);
  const highlightedClaims = new Set(highlights.claimIds);
  const selectedFeature = selection?.kind === 'feature'
    ? features.find(({ id }) => id === selection.id)
    : undefined;
  const selectedClaim = selection?.kind === 'claim'
    ? claims.find(({ id }) => id === selection.id)
    : undefined;

  return (
    <section aria-labelledby={`${headingId}-title`} className="space-y-5">
      <h2 className="text-lg font-semibold" id={`${headingId}-title`}>
        Feature and evidence navigator
      </h2>

      <p aria-live="polite" className="text-sm" role="status">
        {selectedFeature
          ? `Selected feature: ${selectedFeature.label}. Its reciprocal evidence is highlighted.`
          : selectedClaim
            ? `Selected evidence: ${selectedClaim.label}. Every reciprocal feature is highlighted.`
            : 'Select a feature or evidence item to highlight its reciprocal links.'}
      </p>

      <div className="grid gap-5 md:grid-cols-2">
        <section aria-labelledby={`${headingId}-features`} className="space-y-3">
          <h3 className="font-medium" id={`${headingId}-features`}>Features</h3>
          {features.length > 0 ? (
            <ul className="space-y-3">
              {features.map((feature) => {
                const isSelected = selection?.kind === 'feature' && selection.id === feature.id;
                const isHighlighted = highlightedFeatures.has(feature.id);

                return (
                  <li
                    className={`rounded-md border p-3${isHighlighted ? ' border-indigo-700 bg-indigo-50 dark:bg-indigo-950' : ''}`}
                    data-feature-id={feature.id}
                    data-highlighted={isHighlighted ? 'true' : 'false'}
                    key={feature.id}
                  >
                    <button
                      aria-pressed={isSelected}
                      className={`rounded-sm text-left font-medium underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2${isHighlighted ? ' font-semibold' : ''}`}
                      data-highlighted={isHighlighted ? 'true' : 'false'}
                      onClick={() => setSelection({ kind: 'feature', id: feature.id })}
                      type="button"
                    >
                      {feature.label}
                      {isHighlighted && !isSelected ? (
                        <span className="sr-only"> — linked to current selection</span>
                      ) : null}
                    </button>
                    <p className="mt-1 text-sm">Feature status: {feature.status}</p>

                    <h4 className="mt-3 text-sm font-medium">Options</h4>
                    {feature.options.length > 0 ? (
                      <ul className="list-disc pl-5 text-sm">
                        {feature.options.map((option) => (
                          <li key={option.id}>
                            {option.label} — {option.state}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm">No options recorded.</p>
                    )}

                    <p className="mt-2 text-sm">Approval: {feature.approval}</p>

                    <h4 className="mt-3 text-sm font-medium">Affected geometry</h4>
                    {feature.affectedGeometry.length > 0 ? (
                      <ul className="list-disc pl-5 text-sm">
                        {feature.affectedGeometry.map((geometry) => (
                          <li key={geometry.id}>
                            {geometry.label} (ID: {geometry.id}): {geometry.value}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm">No affected geometry recorded.</p>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>No features available.</p>
          )}
        </section>

        <section aria-labelledby={`${headingId}-evidence`} className="space-y-3">
          <h3 className="font-medium" id={`${headingId}-evidence`}>Evidence</h3>
          {claims.length > 0 ? (
            <ul className="space-y-3">
              {claims.map((claim) => {
                const isSelected = selection?.kind === 'claim' && selection.id === claim.id;
                const isHighlighted = highlightedClaims.has(claim.id);

                return (
                  <li
                    className={`rounded-md border p-3${isHighlighted ? ' border-indigo-700 bg-indigo-50 dark:bg-indigo-950' : ''}`}
                    data-claim-id={claim.id}
                    data-highlighted={isHighlighted ? 'true' : 'false'}
                    key={claim.id}
                  >
                    <button
                      aria-pressed={isSelected}
                      className={`rounded-sm text-left font-medium underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2${isHighlighted ? ' font-semibold' : ''}`}
                      data-highlighted={isHighlighted ? 'true' : 'false'}
                      onClick={() => setSelection({ kind: 'claim', id: claim.id })}
                      type="button"
                    >
                      {claim.label}
                      {isHighlighted && !isSelected ? (
                        <span className="sr-only"> — linked to current selection</span>
                      ) : null}
                    </button>
                    <p className="mt-1 text-sm">Evidence status: {claim.status}</p>
                    {!claim.available ? (
                      <p className="mt-2 rounded border border-amber-700 p-2 text-sm" role="alert">
                        {claim.unavailableReason ?? 'This source is unavailable; historical evidence is retained.'}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>No evidence available.</p>
          )}
        </section>
      </div>
    </section>
  );
}
