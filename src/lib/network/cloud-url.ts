/**
 * Whether an address is on Samwell Cloud: the base address itself or something
 * under it, and nothing that only starts with the same letters.
 *
 * A plain prefix match took `https://cloud.example.com.attacker.example/x` and
 * `https://cloud.example.com@attacker.example/` for the cloud, so a feed or a
 * media link could be given the app's identity headers, and an answer from
 * somewhere else could be read as the cloud's. The address has to end there, or
 * go on with a path, a query or a fragment.
 */
export function isCloudUrl(url: string, base: string): boolean {
  if (base.length === 0 || !url.startsWith(base)) return false;
  const next = url.charAt(base.length);
  return next === '' || next === '/' || next === '?' || next === '#';
}
