import { describe, expect, it } from 'vitest';
import { isAllowedOrganizer, parseOrganizerAllowlist } from './organizer-allowlist';

describe('the organizer allowlist', () => {
  it('lets anyone in when unset or blank', () => {
    expect(parseOrganizerAllowlist(undefined)).toBeNull();
    expect(parseOrganizerAllowlist(' , ')).toBeNull();
    expect(isAllowedOrganizer('anyone@example.org', undefined)).toBe(true);
  });

  it('lets in listed addresses, ignoring case and spaces', () => {
    const raw = ' Pat@Example.com , sam@example.net';
    expect(isAllowedOrganizer('pat@example.com', raw)).toBe(true);
    expect(isAllowedOrganizer('SAM@example.net', raw)).toBe(true);
    expect(isAllowedOrganizer('lee@example.com', raw)).toBe(false);
  });

  it('lets in a whole domain written with a leading @', () => {
    const raw = '@example.com';
    expect(isAllowedOrganizer('lee@example.com', raw)).toBe(true);
    expect(isAllowedOrganizer('lee@sub.example.com', raw)).toBe(false);
    expect(isAllowedOrganizer('lee@notexample.com', raw)).toBe(false);
  });

  it('keeps out a sign-in with no email when a list is set', () => {
    expect(isAllowedOrganizer(null, 'pat@example.com')).toBe(false);
  });
});
