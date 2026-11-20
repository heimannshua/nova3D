/**
 * Format the presentation filename for an export ZIP attachment.
 *
 * The subject slug is expected to have been projected by a trusted caller.
 * Noncanonical slugs fall back to "model"; an invalid version has no filename.
 */
export function formatExportZipAttachmentName(
  subjectSlug: string | null | undefined,
  version: number,
): string | null {
  if (!Number.isSafeInteger(version) || version <= 0) {
    return null;
  }

  const slugMatch =
    typeof subjectSlug === "string"
      ? /^[a-z0-9]+(?:-[a-z0-9]+)*$/.exec(subjectSlug)
      : null;
  const slug =
    typeof subjectSlug === "string" &&
    subjectSlug.length > 0 &&
    slugMatch?.[0] === subjectSlug
      ? subjectSlug
      : "model";

  return `${slug}-v${version}.zip`;
}
