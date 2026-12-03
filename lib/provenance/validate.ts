import Ajv2020 from 'ajv/dist/2020.js';
import type {AnySchema} from 'ajv';
import provenanceEnvelopeSchema from '../../schemas/provenance/1.0.0.schema.json';

export type ProvenanceEvidence = {
  readonly evidenceId: string;
  readonly manifestRef: '#/header/manifest';
  readonly digest: string;
  readonly editionId: string;
  readonly editionVersion: string;
  readonly licenseId: string;
  readonly licenseUrl: string;
  readonly attribution: string;
  readonly sourceUrl: string;
};

export type ProvenanceApproval = {
  readonly approvalId: string;
  readonly approverId: string;
  readonly manifestRef: '#/header/manifest';
  readonly digest: string;
};

export type ProvenanceGeometry = {
  readonly geometryId: string;
  readonly manifestRef: '#/header/manifest';
  readonly digest: string;
};

export type ProvenanceManufacturing = {
  readonly manufacturingId: string;
  readonly manifestRef: '#/header/manifest';
  readonly digest: string;
};

/** The typed JSON shape accepted by the provenance envelope schema. */
export type ProvenanceEnvelope = {
  readonly schemaVersion: '1.0.0';
  readonly header: {
    readonly envelopeId: string;
    readonly manifest: {
      readonly manifestId: string;
      readonly digest: string;
    };
  };
  readonly evidence: {readonly items: readonly ProvenanceEvidence[]};
  readonly approvals: {readonly items: readonly ProvenanceApproval[]};
  readonly geometry: {readonly items: readonly ProvenanceGeometry[]};
  readonly manufacturing: {readonly items: readonly ProvenanceManufacturing[]};
};

export type ProvenanceEnvelopeValidation =
  | {readonly ok: true; readonly envelope: ProvenanceEnvelope}
  | {readonly ok: false; readonly errors: readonly string[]};

const ajv = new Ajv2020({allErrors: true});
const validateSchema = ajv.compile(provenanceEnvelopeSchema as AnySchema);

/** Validates only the JSON structure against the checked-in Draft 2020-12 schema. */
export function validateProvenanceEnvelope(value: unknown): ProvenanceEnvelopeValidation {
  try {
    if (validateSchema(value)) {
      return {ok: true, envelope: value as ProvenanceEnvelope};
    }

    return {
      ok: false,
      errors: (validateSchema.errors ?? []).map(error =>
        `${error.instancePath || '/'} ${error.message ?? 'is invalid'}`,
      ),
    };
  } catch {
    return {ok: false, errors: ['value could not be structurally validated']};
  }
}
