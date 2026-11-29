import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { getDb, type Db } from '@/db/client';
import { workspaceMembers } from '@/db/schema/members';
import { organizers } from '@/db/schema/organizers';
import { workspaces } from '@/db/schema/workspaces';
import { makeId } from '@/lib/ids';
import type { Actor } from '@/lib/policy';
import { commitToSlot } from '@/services/commitments';
import { createSignup, publishSignup } from '@/services/signups';
import { addSlot } from '@/services/slots';
import { POST } from './route';

describe('POST /api/public/signups/[slug]/find-my-signup', () => {
  let db: Db;
  let workspaceId: string;
  let organizerId: string;
  let actor: Actor;

  beforeAll(async () => {
    db = getDb();
    organizerId = makeId('org');
    workspaceId = makeId('ws');
    const slug = `find-my-${workspaceId.slice(-8).toLowerCase()}`;
    const email = `${slug}@example.test`;
    await db.transaction(async (tx) => {
      await tx.insert(organizers).values({ id: organizerId, email, name: 'Find Org' });
      await tx
        .insert(workspaces)
        .values({ id: workspaceId, slug, name: 'Find Workspace', type: 'personal', plan: 'free' });
      await tx.insert(workspaceMembers).values({
        id: makeId('mem'),
        workspaceId,
        organizerId,
        role: 'owner',
        status: 'active',
      });
    });
    actor = {
      kind: 'organizer',
      id: organizerId,
      email,
      workspaceIds: [workspaceId],
      workspaceRoles: { [workspaceId]: 'owner' },
    };
  });

  afterAll(async () => {
    await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    await db.delete(organizers).where(eq(organizers.id, organizerId));
  });

  async function publishedWith(settings: Record<string, unknown>): Promise<string> {
    const created = await createSignup(db, actor, workspaceId, {
      title: 'Find my signup',
      settings,
    });
    if (!created.ok) throw new Error(created.error.message);
    const slot = await addSlot(db, actor, created.value.id, {
      values: { what: 'Fruit' },
      capacity: 3,
    });
    if (!slot.ok) throw new Error(slot.error.message);
    const pub = await publishSignup(db, actor, created.value.id);
    if (!pub.ok) throw new Error(pub.error.message);
    const commit = await commitToSlot(db, slot.value.id, {
      name: 'Pat Example',
      email: 'pat@example.com',
      quantity: 1,
    });
    if (!commit.ok) throw new Error(commit.error.message);
    return created.value.slug;
  }

  function post(slug: string) {
    const req = new NextRequest(`http://localhost/api/public/signups/${slug}/find-my-signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
      body: JSON.stringify({ email: 'pat@example.com' }),
    });
    return POST(req, { params: Promise.resolve({ slug }) });
  }

  it('finds the sign-up by default', async () => {
    const res = await post(await publishedWith({}));
    expect(res.status).toBe(200);
  });

  it('answers as for an email with no sign-ups when the organizer turned it off', async () => {
    const res = await post(await publishedWith({ findByEmail: false }));
    expect(res.status).toBe(404);
    expect(res.headers.get('set-cookie')).toBeNull();
  });
});
