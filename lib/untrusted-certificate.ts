const FINGERPRINT_PATTERN = /SHA-256 fingerprint: ((?:[0-9A-F]{2}:){31}[0-9A-F]{2})/;

/**
 * The server certificate fingerprint that the API reports when it refuses an untrusted
 * certificate, or null if the message is about something else.
 */
export function untrustedCertificateFingerprint(message: string | null | undefined): string | null {
  return message?.match(FINGERPRINT_PATTERN)?.[1] ?? null;
}
