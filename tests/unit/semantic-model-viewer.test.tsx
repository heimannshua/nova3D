import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SemanticModelViewer } from '@/components/models/semantic-model-viewer';
import type { ModelInspectionRecord } from '@/lib/model-inspection/record';

const recorded: ModelInspectionRecord = {
  status: 'recorded',
  revisionId: 'revision-42',
  digest: 'sha256:abc123',
  featureId: 'feature-bracket',
  evidenceId: 'evidence-bracket-1',
};

describe('SemanticModelViewer', () => {
  it('renders the supplied version, digest, feature, and evidence identifiers unchanged', () => {
    const markup = renderToStaticMarkup(<SemanticModelViewer record={recorded} />);

    expect(markup).toContain('revision-42');
    expect(markup).toContain('sha256:abc123');
    expect(markup).toContain('feature-bracket');
    expect(markup).toContain('evidence-bracket-1');
  });

  it('announces preview-only and non-qualified state accessibly', () => {
    const markup = renderToStaticMarkup(<SemanticModelViewer record={recorded} />);

    expect(markup).toContain('role="status"');
    expect(markup).toContain('Preview only');
    expect(markup).toContain('Not qualified');
  });

  it('shows an unavailable record without leaking identifiers', () => {
    const markup = renderToStaticMarkup(
      <SemanticModelViewer record={{ status: 'unavailable' }} />,
    );

    expect(markup).toContain('role="status"');
    expect(markup).toContain('Preview only');
    expect(markup).not.toContain('revision-42');
    expect(markup).not.toContain('feature-bracket');
    expect(markup).not.toContain('evidence-bracket-1');
  });
});
