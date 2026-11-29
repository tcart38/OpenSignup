/**
 * A participant's name as first name and last initial: "Pat Smith" is
 * "Pat S.", "Mary Ann van Dyke" is "Mary D.". A single word is left as it is,
 * since there's no last name to shorten.
 */
export function firstNameLastInitial(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] ?? '';
  const last = parts[parts.length - 1] ?? '';
  const initial = [...last][0]?.toLocaleUpperCase() ?? '';
  return `${parts[0]} ${initial}.`;
}
