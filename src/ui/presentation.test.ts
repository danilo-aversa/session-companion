import { describe, expect, it } from "vitest";
import { errorText, previewSummary, SUMMARY_PREVIEW_POINTS } from "./presentation";
import { readJsonFile } from "../domain/manifest";

describe("summary preview", () => {
  it("preserves empty and short text exactly", () => {
    for (const text of ["", "line 1\nline 2", "<script>literal text</script>", "😀"]) {
      expect(previewSummary(text)).toEqual({ text, truncated: false });
    }
  });
  it("preserves exactly the boundary and bounds longer ASCII summaries", () => {
    const text = "a".repeat(SUMMARY_PREVIEW_POINTS);
    expect(previewSummary(text)).toEqual({ text, truncated: false });
    expect(previewSummary(text + "z".repeat(1024 * 1024))).toEqual({ text, truncated: true });
  });
  it("counts Unicode code points and never splits a surrogate pair", () => {
    const text = "😀".repeat(SUMMARY_PREVIEW_POINTS);
    expect(previewSummary(text)).toEqual({ text, truncated: false });
    expect(previewSummary(text + "😀")).toEqual({ text, truncated: true });
    const mixed = "a".repeat(SUMMARY_PREVIEW_POINTS - 1) + "😀";
    expect(previewSummary(mixed + "z")).toEqual({ text: mixed, truncated: true });
  });
});

describe("shared file transport contract used by Workspace", () => {
  it("accepts UTF-8 text including multibyte characters and strips UTF-8 BOM", async () => {
    const text = '{"title":"é 😀"}';
    const file = new Blob([text]);
    expect(await readJsonFile(file, file.size)).toBe(text);
    expect(await readJsonFile(new Blob(["\uFEFF" + text]), file.size + 3)).toBe(text);
  });
  it("rejects oversized files before reading", async () => {
    const file = new Blob(["12345"]);
    let reads = 0;
    file.arrayBuffer = async () => { reads++; return new ArrayBuffer(0); };
    await expect(readJsonFile(file, 4)).rejects.toThrow("File exceeds size limit");
    expect(reads).toBe(0);
  });
  it("rejects invalid UTF-8 rather than inserting replacement characters", async () => {
    for (const bytes of [[0xc3, 0x28], [0xf0, 0x9f], [0xff], [0xed, 0xa0, 0x80]]) {
      const file = new Blob([Uint8Array.from(bytes)]);
      await expect(readJsonFile(file, 10)).rejects.toThrow("Invalid UTF-8");
    }
  });
  it("rejects malformed bytes inside otherwise valid JSON", async () => {
    const file = new Blob(['{"schemaVersion":1,"id":"qa","title":"', Uint8Array.of(0xff), '","summary":""}']);
    await expect(readJsonFile(file, 1024)).rejects.toThrow("Invalid UTF-8");
  });
  it("propagates read failures rather than misreporting them as invalid encoding", async () => {
    const file = new Blob(["{}"]);
    file.arrayBuffer = async () => { throw new Error("Read denied"); };
    await expect(readJsonFile(file, 10)).rejects.toThrow("Read denied");
  });
  it("rejects inconsistent buffer length as a defensive check", async () => {
    const file = new Blob(["{}"]);
    file.arrayBuffer = async () => new ArrayBuffer(20);
    await expect(readJsonFile(file, 10)).rejects.toThrow("File exceeds size limit");
  });
});

describe("storage error context", () => {
  it("preserves service validation messages", () => {
    expect(errorText(new Error("Adventure ID already exists"))).toBe("Adventure ID already exists");
  });
  it("provides non-destructive recovery context for quota, permissions and closed connection", () => {
    expect(errorText(new DOMException("QA quota", "QuotaExceededError"))).toContain("QA quota");
    expect(errorText(new DOMException("QA quota", "QuotaExceededError"))).toContain("Export a backup");
    expect(errorText(new DOMException("QA denied", "SecurityError"))).toContain("permissions");
    expect(errorText(new DOMException("QA closed", "InvalidStateError"))).toContain("Reload");
    expect(errorText(new DOMException("QA unknown", "UnknownError"))).toBe("QA unknown");
  });
  it("handles unknown and empty failures", () => {
    expect(errorText(null)).toBe("Unexpected local storage error");
    expect(errorText(new Error(""))).toBe("Unexpected local storage error");
  });
});
