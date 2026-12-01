import {describe, expect, it} from 'vitest';
import {projectPreviewDisposition} from '@/lib/offline/preview-disposition';

describe('test-engine preview disposition', () => {
  it('projects completed output as a nonqualified preview with no privileged capabilities', () => {
    expect(projectPreviewDisposition('complete')).toEqual({
      status: 'nonqualified-preview',
      capabilities: {
        export: false,
        approval: false,
        manufacturing: false,
      },
    });
  });

  it('projects interrupted output as incomplete and denies every privileged capability', () => {
    expect(projectPreviewDisposition('interrupted')).toEqual({
      status: 'incomplete',
      capabilities: {
        export: false,
        approval: false,
        manufacturing: false,
      },
    });
  });
});
