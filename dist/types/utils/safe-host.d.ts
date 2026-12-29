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
export default function safeHost(value: string, fallback: string): string;
//# sourceMappingURL=safe-host.d.ts.map