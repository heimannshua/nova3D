import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { VersionComparison } from '@/components/models/version-comparison';

const comparison = {
  leftRevisionLabel: 'Left revision · rev-left',
  rightRevisionLabel: 'Right revision · rev-right',
  sections: [
    {
      title: 'Dimensions',
      rows: [
        {
          label: 'Width',
          status: 'changed',
          leftValue: '10 mm',
          rightValue: '12 mm',
        },
        {
          label: 'Material',
          status: 'unchanged',
          leftValue: 'Aluminum',
          rightValue: 'Aluminum',
        },
        {
          label: 'Mass',
          status: 'unavailable',
          leftValue: 'Unavailable',
          rightValue: 'Unavailable',
        },
      ],
    },
    {
      title: 'Governance',
      rows: [
        {
          label: 'Approval',
          kind: 'approval',
          status: 'unavailable',
          leftValue: 'Fixture data only',
          rightValue: 'Fixture data only',
        },
        {
          label: 'Validation',
          kind: 'validation',
          status: 'unchanged',
          leftValue: 'Fixture pass',
          rightValue: 'Fixture pass',
        },
      ],
    },
  ],
} satisfies Parameters<typeof VersionComparison>[0];

describe('VersionComparison', () => {
  it('renders the supplied labels and ordered semantic rows with explicit statuses', () => {
    const markup = renderToStaticMarkup(<VersionComparison {...comparison} />);

    expect(markup).toContain('Left revision · rev-left');
    expect(markup).toContain('Right revision · rev-right');
    expect(markup).toContain('data-status="changed"');
    expect(markup).toContain('data-status="unchanged"');
    expect(markup).toContain('data-status="unavailable"');
    expect(markup).toContain('Changed');
    expect(markup).toContain('Unchanged');
    expect(markup).toContain('Unavailable');
    expect(markup.indexOf('Dimensions')).toBeLessThan(markup.indexOf('Width'));
    expect(markup.indexOf('Width')).toBeLessThan(markup.indexOf('Material'));
    expect(markup.indexOf('Material')).toBeLessThan(markup.indexOf('Mass'));
    expect(markup.indexOf('Mass')).toBeLessThan(markup.indexOf('Governance'));
    expect(markup).toContain('10 mm');
    expect(markup).toContain('12 mm');
    expect(markup).toContain('Aluminum');
  });

  it('labels approval and validation rows as fixture data', () => {
    const markup = renderToStaticMarkup(<VersionComparison {...comparison} />);

    expect(markup).toContain('Fixture approval row');
    expect(markup).toContain('Fixture validation row');
    expect(markup).toContain('Fixture data only');
    expect(markup).toContain('Fixture pass');
  });

  it('uses a distinct accessible title id for each comparison instance', () => {
    const markup = renderToStaticMarkup(
      <>
        <VersionComparison {...comparison} />
        <VersionComparison {...comparison} />
      </>,
    );
    const labelledByIds = Array.from(
      markup.matchAll(/<section\b[^>]*aria-labelledby="([^"]+)"/g),
      (match) => match[1],
    );
    const headingIds = Array.from(markup.matchAll(/<h2\b[^>]*\bid="([^"]+)"/g), (match) => match[1]);

    expect(labelledByIds).toHaveLength(2);
    expect(new Set(labelledByIds).size).toBe(2);
    expect(headingIds).toEqual(labelledByIds);
  });
});
