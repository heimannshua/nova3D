import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { StaticModelFallback } from '@/components/models/static-model-fallback';

describe('StaticModelFallback', () => {
  it('uses a unique title id for each rendered instance', () => {
    const html = renderToStaticMarkup(
      <>
        <StaticModelFallback record={{ status: 'unavailable' }} features={[]} />
        <StaticModelFallback record={{ status: 'unavailable' }} features={[]} />
      </>,
    );
    const titleIds = [...html.matchAll(/<h2 id="([^"]+)">Static semantic model details<\/h2>/g)].map(
      ([, id]) => id,
    );
    const labelledByIds = [...html.matchAll(/<section aria-labelledby="([^"]+)">/g)].map(
      ([, id]) => id,
    );

    expect(titleIds).toHaveLength(2);
    expect(new Set(titleIds).size).toBe(2);
    expect(labelledByIds).toEqual(titleIds);
  });

  it('renders caller supplied version-bound feature, evidence, and dimension data as a static fallback', () => {
    const html = renderToStaticMarkup(
      <StaticModelFallback
        record={{
          status: 'recorded',
          revisionId: 'revision-42',
          digest: 'sha256:version-42',
          featureId: 'feature-boss-7',
          evidenceId: 'evidence-drawing-3',
        }}
        features={[
          {
            id: 'feature-boss-7',
            label: 'Mounting boss',
            evidence: [{ id: 'evidence-drawing-3', label: 'Drawing sheet 3' }],
            dimensions: [
              { id: 'dimension-length-1', label: 'Overall length', value: '120 mm' },
            ],
          },
        ]}
      />,
    );

    expect(html).toContain('Static semantic model details');
    expect(html).toContain('Interactive 3D preview is unavailable');
    expect(html).toContain('revision-42');
    expect(html).toContain('sha256:version-42');
    expect(html).toContain('feature-boss-7');
    expect(html).toContain('Mounting boss');
    expect(html).toContain('evidence-drawing-3');
    expect(html).toContain('Drawing sheet 3');
    expect(html).toContain('dimension-length-1');
    expect(html).toContain('Overall length');
    expect(html).toContain('120 mm');
    expect(html).not.toContain('<canvas');
    expect(html).not.toContain('<button');
  });
});
