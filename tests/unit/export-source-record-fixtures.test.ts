import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const readFixture = <T>(name: string): T =>
  JSON.parse(
    readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'),
  ) as T;

type AttributionCase = {
  id: string;
  input: {
    manifestId: string;
    citedEdition: { id: string; version: string; manifestId: string };
    edition: {
      id: string;
      version: string;
      manifestId: string;
      attribution?: {
        manifestId: string;
        licenseIdentifier?: string;
        licenseLink?: string;
        requiredAttribution?: string;
        sourceUrl?: string;
      };
    };
  };
  expected: { referenceComplete: boolean; reason: string };
};

type AttributionFixture = { story: string; cases: AttributionCase[] };

type BilingualEdition = {
  id: string;
  original: {
    language: string;
    direction: string;
    anchorId: string;
    counterpartAnchorId: string;
    text: string;
  };
  translation: {
    language: string;
    direction: string;
    anchorId: string;
    counterpartAnchorId: string;
    text: string;
    explanation: string;
  };
  attribution?: { editionId: string; title: string; creator: string; license: string };
};

type BilingualFixture = {
  edition: BilingualEdition;
  expected: {
    sectionOrder: string[];
    original: { language: string; direction: string; visibleText: string };
    translation: {
      language: string;
      direction: string;
      visibleText: string;
      visibleExplanation: string;
    };
    attributionEditionId: string;
  };
  invalidCases: Array<{
    id: string;
    editionPatch: Array<{ op: 'remove'; path: string }>;
    expectedIssue: string;
  }>;
};

const attribution = readFixture<AttributionFixture>(
  'story-6.6-edition-attribution.json',
);
const bilingual = readFixture<BilingualFixture>(
  'story-6.7-bilingual-source-record.json',
);

const hasText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const attributionIsComplete = (item: AttributionCase['input']): boolean => {
  const { manifestId, citedEdition, edition } = item;
  const metadata = edition.attribution;

  return (
    manifestId === citedEdition.manifestId &&
    manifestId === edition.manifestId &&
    citedEdition.id === edition.id &&
    citedEdition.version === edition.version &&
    metadata?.manifestId === manifestId &&
    hasText(metadata.licenseIdentifier) &&
    hasText(metadata.licenseLink) &&
    hasText(metadata.requiredAttribution) &&
    hasText(metadata.sourceUrl)
  );
};

const bilingualFixtureIsComplete = (
  fixture: Pick<BilingualFixture, 'edition' | 'expected'>,
): boolean => {
  const { edition, expected } = fixture;

  return (
    edition.original.language === 'he' &&
    edition.original.direction === 'rtl' &&
    edition.translation.language === 'en' &&
    edition.translation.direction === 'ltr' &&
    hasText(edition.original.text) &&
    hasText(edition.translation.text) &&
    hasText(edition.original.anchorId) &&
    hasText(edition.translation.anchorId) &&
    edition.original.anchorId !== edition.translation.anchorId &&
    edition.original.counterpartAnchorId === edition.translation.anchorId &&
    edition.translation.counterpartAnchorId === edition.original.anchorId &&
    hasText(edition.translation.explanation) &&
    expected.original.visibleText === edition.original.text &&
    expected.translation.visibleText === edition.translation.text &&
    expected.translation.visibleExplanation === edition.translation.explanation &&
    expected.attributionEditionId === edition.attribution?.editionId &&
    edition.attribution?.editionId === edition.id &&
    hasText(edition.attribution.title) &&
    hasText(edition.attribution.creator) &&
    hasText(edition.attribution.license)
  );
};

const applyRemovePatches = <T extends object>(value: T, paths: string[]): T => {
  const clone = structuredClone(value) as Record<string, unknown>;
  for (const path of paths) {
    const parts = path
      .split('/')
      .slice(1)
      .map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'));
    const key = parts.pop();
    let parent: Record<string, unknown> | unknown[] = clone;
    for (const part of parts) {
      parent = (parent as Record<string, unknown>)[part] as
        | Record<string, unknown>
        | unknown[];
    }
    if (Array.isArray(parent)) parent.splice(Number(key), 1);
    else delete parent[key as string];
  }
  return clone as T;
};

describe('export source record fixtures', () => {
  it('contains the complete same-manifest same-edition attribution case and required fields', () => {
    expect(attribution.story).toBe('6.6');
    const positive = attribution.cases.find(
      ({ id }) => id === 'same-edition-metadata-resolves',
    );

    expect(positive).toBeDefined();
    expect(positive?.expected.referenceComplete).toBe(true);
    expect(attributionIsComplete(positive!.input)).toBe(true);
    expect(Object.keys(positive!.input.edition.attribution ?? {}).sort()).toEqual(
      [
        'licenseIdentifier',
        'licenseLink',
        'manifestId',
        'requiredAttribution',
        'sourceUrl',
      ].sort(),
    );
  });

  it.each([
    'same-edition-label-different-version',
    'attribution-only-in-second-manifest',
    'missing-license-identifier',
  ])('includes incomplete attribution negative case %s', (id) => {
    const negative = attribution.cases.find((item) => item.id === id);

    expect(negative).toBeDefined();
    expect(negative?.expected.referenceComplete).toBe(false);
    expect(attributionIsComplete(negative!.input)).toBe(false);
  });

  it('keeps a distinct Hebrew original and English translation with reciprocal anchors', () => {
    expect(bilingual.edition.original.language).toBe('he');
    expect(bilingual.edition.original.direction).toBe('rtl');
    expect(bilingual.edition.translation.language).toBe('en');
    expect(bilingual.edition.translation.direction).toBe('ltr');
    expect(bilingual.edition.original.text).not.toBe(
      bilingual.edition.translation.text,
    );
    expect(bilingual.edition.original.anchorId).not.toBe(
      bilingual.edition.translation.anchorId,
    );
    expect(bilingual.edition.original.counterpartAnchorId).toBe(
      bilingual.edition.translation.anchorId,
    );
    expect(bilingual.edition.translation.counterpartAnchorId).toBe(
      bilingual.edition.original.anchorId,
    );
    expect(bilingualFixtureIsComplete(bilingual)).toBe(true);
    expect(bilingual.expected.sectionOrder).toEqual([
      'original',
      'translation',
      'attribution',
    ]);
  });

  it('rejects blank explanations and expected values that diverge from the edition', () => {
    const blankExplanation = structuredClone(bilingual);
    blankExplanation.edition.translation.explanation = '  ';
    expect(bilingualFixtureIsComplete(blankExplanation)).toBe(false);

    const alteredOriginalText = structuredClone(bilingual);
    alteredOriginalText.expected.original.visibleText = 'altered';
    expect(bilingualFixtureIsComplete(alteredOriginalText)).toBe(false);

    const alteredTranslationText = structuredClone(bilingual);
    alteredTranslationText.expected.translation.visibleText = 'altered';
    expect(bilingualFixtureIsComplete(alteredTranslationText)).toBe(false);

    const alteredVisibleExplanation = structuredClone(bilingual);
    alteredVisibleExplanation.expected.translation.visibleExplanation = 'altered';
    expect(bilingualFixtureIsComplete(alteredVisibleExplanation)).toBe(false);

    const alteredAttributionEditionId = structuredClone(bilingual);
    alteredAttributionEditionId.expected.attributionEditionId = 'altered';
    expect(bilingualFixtureIsComplete(alteredAttributionEditionId)).toBe(false);
  });

  it.each([
    'missing-reciprocal-anchor',
    'missing-edition-attribution',
  ])('includes incomplete bilingual negative case %s', (id) => {
    const negative = bilingual.invalidCases.find((item) => item.id === id);

    expect(negative).toBeDefined();
    expect(hasText(negative?.expectedIssue)).toBe(true);
    const incompleteEdition = applyRemovePatches(
      bilingual.edition,
      negative!.editionPatch.map(({ path }) => path),
    );
    expect(
      bilingualFixtureIsComplete({
        edition: incompleteEdition,
        expected: bilingual.expected,
      }),
    ).toBe(false);
  });
});
