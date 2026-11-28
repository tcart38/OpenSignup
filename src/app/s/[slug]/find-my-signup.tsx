'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { FormError } from '@/components/ui/form-error';
import { INPUT_CLASS } from './participant-fields';

/**
 * "Already signed up?" under the slots: the participant types the email they
 * signed up with, and the page reloads showing their sign-ups with an Edit
 * link on each (`/api/public/signups/[slug]/find-my-signup` remembers them in
 * this browser). For someone on another device, or who lost the email.
 */
export default function FindMySignup({ slug }: { slug: string }) {
  const t = useTranslations('participant.findSignup');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/signups/${encodeURIComponent(slug)}/find-my-signup`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (res.ok) {
        setOpen(false);
        setEmail('');
        router.refresh();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
      const code = body?.error?.code;
      setError(
        code === 'not_found'
          ? t('notFound')
          : code === 'rate_limited'
            ? t('rateLimited')
            : code === 'invalid_input'
              ? t('invalid')
              : t('failed'),
      );
    } catch {
      setError(t('failed'));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <p className="text-sm text-ink-muted">
        {t('prompt')}{' '}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="font-medium text-brand hover:underline"
        >
          {t('open')}
        </button>
      </p>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-3 rounded-2xl border border-surface-sunk bg-white p-4"
    >
      <div>
        <label htmlFor={inputId} className="mb-1 block text-sm font-medium">
          {t('label')}
        </label>
        <p className="mb-2 text-xs text-ink-muted">{t('help')}</p>
        <input
          id={inputId}
          type="email"
          name="email"
          required
          autoFocus
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={INPUT_CLASS}
        />
      </div>
      {error ? <FormError>{error}</FormError> : null}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          className="flex-1 rounded-lg border border-surface-sunk px-4 py-3 text-sm font-medium transition hover:bg-surface-raised"
        >
          {t('cancel')}
        </button>
        <button
          type="submit"
          disabled={busy}
          className="flex-1 rounded-lg bg-brand px-4 py-3 text-sm font-medium text-white transition hover:bg-brand-hover disabled:opacity-50"
        >
          {busy ? t('finding') : t('submit')}
        </button>
      </div>
    </form>
  );
}
