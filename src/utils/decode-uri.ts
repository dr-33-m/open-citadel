/**
 * `decodeURIComponent`, or the text as it was where it is not encoded: a file
 * called "100%.epub" is a name with a % in it, and decoding that throws, which
 * used to fail the whole folder's sync, or the whole book. Pure.
 */
export function decodeUri(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
