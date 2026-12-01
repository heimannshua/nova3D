export type TestEngineDraftState = 'complete' | 'interrupted';

export type PreviewDisposition = {
  status: 'nonqualified-preview' | 'incomplete';
  capabilities: {
    export: false;
    approval: false;
    manufacturing: false;
  };
};

const DENIED_CAPABILITIES = {
  export: false,
  approval: false,
  manufacturing: false,
} as const;

export function projectPreviewDisposition(
  draftState: TestEngineDraftState,
): PreviewDisposition {
  return {
    status: draftState === 'complete' ? 'nonqualified-preview' : 'incomplete',
    capabilities: {...DENIED_CAPABILITIES},
  };
}
