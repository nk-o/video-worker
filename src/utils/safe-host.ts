import trimTrailingSlash from './trim-trailing-slash';

/**
 * Keep a player host option only when it is an absolute `https` URL.
 *
 * The host decides the origin of the embed iframe, so it must be a real
 * `https` origin such as `https://player.vimeo.com`. Anything else (another
 * scheme, a relative value, or text that is not a URL) falls back to the
 * default host instead of being used as given.
 *
 * @param {string} value - host option as provided.
 * @param {string} fallback - default host to use when the value is not https.
 *
 * @returns {string} - the trimmed https host, or the trimmed fallback.
 */
export default function safeHost(value: string, fallback: string): string {
  if (typeof value === 'string') {
    try {
      const url = new URL(value);

      if (url.protocol === 'https:') {
        // Return the normalized address, not the raw input, so a value such as
        // `https:host` or one with surrounding spaces becomes a real origin
        // before it is joined with the video path.
        return trimTrailingSlash(url.origin + url.pathname);
      }
    } catch {
      // Not an absolute URL; use the fallback.
    }
  }

  return trimTrailingSlash(fallback);
}
