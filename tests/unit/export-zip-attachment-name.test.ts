import { describe, expect, it } from "vitest";
import { formatExportZipAttachmentName } from "../../lib/manufacturing/export-zip-attachment-name";

describe("formatExportZipAttachmentName", () => {
  it("formats a canonical subject slug", () => {
    expect(formatExportZipAttachmentName("altar-ramp", 12)).toBe("altar-ramp-v12.zip");
  });

  it.each(["\n", "\r\n", "\r"])("falls back for a terminal line ending %j", (lineEnding) => {
    expect(formatExportZipAttachmentName(`altar-ramp${lineEnding}`, 12)).toBe("model-v12.zip");
  });

  it("falls back when the subject slug is missing", () => {
    expect(formatExportZipAttachmentName(undefined, 12)).toBe("model-v12.zip");
  });
});
