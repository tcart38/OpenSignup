import type { NextRequest } from 'next/server';
import { extractClientIp } from '@/auth/request-context';
import { getDb } from '@/db/client';
import { fail, handle, ok, readJson } from '@/lib/api-response';
import { serviceError } from '@/lib/errors';
import { consumeRateLimit, ipSubject, RateLimits } from '@/lib/rate-limit';
import {
  appendReturningCommit,
  COMMIT_COOKIE_NAME,
  setReturningCommitCookie,
} from '@/lib/returning-participant';
import { EmailSchema } from '@/schemas/common';
import { allowsFindByEmail } from '@/schemas/signups';
import { findCommitmentsByEmail } from '@/services/commitments';
import { getSignupRowBySlug } from '@/services/signups';

/**
 * "Find my signup": a participant types the email they signed up with, and
 * this browser remembers their sign-ups on this signup, as it would have had
 * they signed up here. The signup page then shows each one with its Edit
 * link. The email is the only proof asked for, so the route is metered per IP
 * before it reads anything, and a signup that doesn't exist answers the same
 * as an email that made no sign-ups.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const db = getDb();
    await consumeRateLimit(
      db,
      RateLimits.findSignupByEmailPerIp,
      ipSubject(extractClientIp(req.headers)),
    );
    const body = (await readJson(req)) as { email?: unknown } | null;
    const parsed = EmailSchema.safeParse(body?.email);
    if (!parsed.success) {
      return fail(serviceError('invalid_input', 'a valid email is required', { field: 'email' }));
    }
    const notFound = serviceError('not_found', 'no sign-ups found for that email');
    const row = await getSignupRowBySlug(db, slug);
    if (
      !row ||
      row.deletedAt ||
      row.status === 'draft' ||
      row.status === 'archived' ||
      !allowsFindByEmail(row.settings)
    ) {
      return fail(notFound);
    }
    const found = await findCommitmentsByEmail(db, row.id, parsed.data);
    if (found.length === 0) return fail(notFound);

    const now = new Date();
    let raw = req.cookies.get(COMMIT_COOKIE_NAME)?.value ?? null;
    // Oldest first, so the newest ends up at the front, as signing up does.
    for (const c of found) {
      raw = appendReturningCommit(
        raw,
        { commitmentId: c.id, token: c.editToken, signupId: row.id, slotAt: c.slotAt },
        now,
      );
    }
    const response = ok({ count: found.length });
    setReturningCommitCookie(response, raw ?? '', now);
    return response;
  });
}
