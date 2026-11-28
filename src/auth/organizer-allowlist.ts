import { normalizeEmail } from '@/schemas/common';

/**
 * Who may sign in as an organizer, from `ORGANIZER_EMAILS`: a comma-separated
 * list of addresses (`pat@example.com`) and whole domains (`@example.com`).
 * Unset or blank lets anyone in, as OpenSignup always has. Participants never
 * sign in, so this only guards the organizer app.
 */
export function parseOrganizerAllowlist(raw: string | undefined): string[] | null {
  const entries = (raw ?? '')
    .split(',')
    .map((e) => normalizeEmail(e))
    .filter(Boolean);
  return entries.length ? entries : null;
}

export function isAllowedOrganizer(
  email: string | null | undefined,
  raw: string | undefined,
): boolean {
  const allow = parseOrganizerAllowlist(raw);
  if (allow === null) return true;
  if (!email) return false;
  const address = normalizeEmail(email);
  const domain = address.slice(address.lastIndexOf('@'));
  return allow.some((entry) => (entry.startsWith('@') ? entry === domain : entry === address));
}
