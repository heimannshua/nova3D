import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type SourceRecordFixture = {
  edition: {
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
    attribution: {
      editionId: string;
      title: string;
      creator: string;
      license: string;
    };
  };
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
};

const fixture = JSON.parse(
  readFileSync(
    new URL('../fixtures/story-6.7-bilingual-source-record.json', import.meta.url),
    'utf8',
  ),
) as SourceRecordFixture;

const { edition, expected } = fixture;

describe('Story 6.7 bilingual source record fixture', () => {
  it('keeps the Hebrew original distinct from the English translation and explanation', () => {
    expect(expected.sectionOrder).toEqual(['original', 'translation', 'attribution']);
    expect(edition.original.language).toBe('he');
    expect(edition.original.direction).toBe('rtl');
    expect(edition.translation.language).toBe('en');
    expect(edition.translation.direction).toBe('ltr');
    expect(edition.original.text).toBe(expected.original.visibleText);
    expect(edition.translation.text).toBe(expected.translation.visibleText);
    expect(edition.translation.explanation).toBe(expected.translation.visibleExplanation);
    expect(edition.original.text).not.toBe(edition.translation.text);
  });

  it('uses stable reciprocal anchors between the original and translation', () => {
    expect(edition.original.anchorId).toBe('folding-note-original-he');
    expect(edition.translation.anchorId).toBe('folding-note-translation-en');
    expect(edition.original.counterpartAnchorId).toBe(edition.translation.anchorId);
    expect(edition.translation.counterpartAnchorId).toBe(edition.original.anchorId);
  });

  it('attributes the source to the same edition with the required metadata', () => {
    expect(edition.attribution.editionId).toBe(edition.id);
    expect(edition.attribution.editionId).toBe(expected.attributionEditionId);
    expect(edition.attribution.title).toBe('Folding note');
    expect(edition.attribution.creator).toBe('Synthetic fixture author');
    expect(edition.attribution.license).toBe('CC0-1.0');
  });

  it('preserves the literal angle brackets and ampersands in both texts', () => {
    expect(edition.original.text).toBe(expected.original.visibleText);
    expect(edition.original.text).toContain('<');
    expect(edition.original.text).toContain('&');
    expect(edition.translation.text).toBe(expected.translation.visibleText);
    expect(edition.translation.text).toContain('<A>');
    expect(edition.translation.text).toContain('&');
  });
});
