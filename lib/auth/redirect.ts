export function sanitizeRedirectPath(
  candidate: string | null | undefined,
  fallback = "/chat"
): string {
  if (!candidate) return fallback;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return fallback;
  }
  return trimmed;
}
