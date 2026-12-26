export const MAX_SCRAP_IMAGES = 10;

/**
 * Parses a stored image URL field that may contain:
 * - null / undefined / empty string -> []
 * - a single URL string (legacy format) -> [url]
 * - a JSON array string of URLs -> [url1, url2, ...]
 * - a string[] array -> [url1, url2, ...]
 */
export function parseImageUrls(value: unknown): string[] {
  if (value === null || value === undefined) return [];

  if (Array.isArray(value)) {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of value) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
      }
    }
    return result;
  }

  if (typeof value !== 'string') return [];
  const trimmed = value.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parseImageUrls(parsed);
      }
    } catch {
      // Fall through if malformed JSON
    }
  }

  return [trimmed];
}

/**
 * Serializes an array of image URLs back into a backward-compatible string:
 * - 0 URLs -> null
 * - 1 URL  -> plain URL string (100% compatible with legacy single-URL records)
 * - 2+ URLs -> JSON array string
 */
export function serializeImageUrls(urls: string[]): string | null {
  const unique = parseImageUrls(urls);
  if (unique.length === 0) return null;
  if (unique.length === 1) return unique[0];
  return JSON.stringify(unique);
}
