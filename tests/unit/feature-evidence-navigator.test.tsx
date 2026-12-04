import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  FeatureEvidenceNavigator,
  getReciprocalEvidenceHighlights,
  type FeatureEvidenceNavigatorProps,
} from '@/components/models/feature-evidence-navigator';

const props: FeatureEvidenceNavigatorProps = {
  features: [
    {
      id: 'feature-boss',
      label: 'Mounting boss',
      status: 'Approved',
      options: [
        { id: 'option-round', label: 'Round', state: 'selected' },
        { id: 'option-square', label: 'Square', state: 'rejected' },
      ],
      approval: 'Approved by reviewer on 2026-11-30',
      affectedGeometry: [{ id: 'face-17', label: 'Top face', value: 'Face 17' }],
    },
    {
      id: 'feature-rib',
      label: 'Support rib',
      status: 'Needs review',
      options: [],
      approval: 'Pending approval',
      affectedGeometry: [{ id: 'face-22', label: 'Side face', value: 'Face 22' }],
    },
  ],
  claims: [
    {
      id: 'claim-drawing',
      label: 'Drawing sheet 3',
      status: 'Historical evidence',
      available: false,
      unavailableReason: 'The source is disabled; this historical evidence is retained.',
    },
  ],
  links: {
    features: [
      { featureId: 'feature-boss', claimIds: ['claim-drawing'] },
      { featureId: 'feature-rib', claimIds: ['claim-drawing'] },
    ],
    claims: [{ claimId: 'claim-drawing', featureIds: ['feature-boss', 'feature-rib'] }],
  },
};

describe('FeatureEvidenceNavigator', () => {
  it('renders caller-provided feature details and unavailable historical evidence accessibly', () => {
    const html = renderToStaticMarkup(<FeatureEvidenceNavigator {...props} />);

    expect(html).toContain('Mounting boss');
    expect(html).toContain('Support rib');
    expect(html).toContain('Approved');
    expect(html).toContain('Round');
    expect(html).toContain('selected');
    expect(html).toContain('Square');
    expect(html).toContain('rejected');
    expect(html).toContain('Approved by reviewer on 2026-11-30');
    expect(html).toContain('Top face');
    expect(html).toContain('face-17');
    expect(html).toContain('Face 17');
    expect(html).toContain('Drawing sheet 3');
    expect(html).toContain('The source is disabled; this historical evidence is retained.');
    expect(html).toMatch(/role="alert"/);
    expect(html).toMatch(/<button[^>]+type="button"/);
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('<form');
    expect(html).not.toContain('<canvas');
  });

  it('highlights every reciprocal counterpart for feature and claim selection', () => {
    expect(
      getReciprocalEvidenceHighlights('feature', 'feature-boss', props.links),
    ).toEqual({
      featureIds: ['feature-boss'],
      claimIds: ['claim-drawing'],
    });

    expect(
      getReciprocalEvidenceHighlights('claim', 'claim-drawing', props.links),
    ).toEqual({
      featureIds: ['feature-boss', 'feature-rib'],
      claimIds: ['claim-drawing'],
    });
  });

  it('marks selected and reciprocal rows for assistive technology and visual styling', () => {
    const html = renderToStaticMarkup(
      <FeatureEvidenceNavigator {...props} initialSelection={{ kind: 'claim', id: 'claim-drawing' }} />,
    );

    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('data-highlighted="true"');
    expect(html).toContain('Mounting boss');
    expect(html).toContain('Support rib');
  });
});
