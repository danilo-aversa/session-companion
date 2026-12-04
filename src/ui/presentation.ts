/** Presentation-only helpers. Domain validation and persistence stay in Development. */
export function errorText(error: unknown): string {
  const message = (error instanceof DOMException || error instanceof Error) && error.message
    ? error.message
    : "Unexpected local storage error";
  if (error instanceof DOMException) {
    if (error.name === "QuotaExceededError") return `${message}. Browser storage quota may be exhausted. Export a backup if possible and free storage before retrying.`;
    if (error.name === "SecurityError") return `${message}. Check browser storage permissions and retry.`;
    if (error.name === "InvalidStateError") return `${message}. The storage connection may be closed. Reload this page and retry.`;
  }
  return message;
}

export const SUMMARY_PREVIEW_POINTS = 4096;
export function previewSummary(text: string): { text: string; truncated: boolean } {
  if (text.length <= SUMMARY_PREVIEW_POINTS) return { text, truncated: false };
  // Bound initial rendering without splitting surrogate pairs or copying the whole document.
  let end = 0;
  let count = 0;
  for (const point of text) {
    if (count === SUMMARY_PREVIEW_POINTS) return { text: text.slice(0, end), truncated: true };
    end += point.length;
    count++;
  }
  return { text, truncated: false };
}

/** Check the file byte bound before allocating a buffer. Reject invalid UTF-8, not silently replacing bytes. */
export async function readJsonFile(file: Blob, maxBytes: number): Promise<string> {
  if (file.size > maxBytes) throw new Error(`File exceeds size limit (${maxBytes / 1048576} MiB)`);
  const buffer = await file.arrayBuffer();
  if (buffer.byteLength > maxBytes) throw new Error("File exceeds size limit");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new Error("Invalid UTF-8 encoding. Choose a UTF-8 JSON file.");
  }
}
