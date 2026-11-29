import { ImageResponse } from 'next/og';
import { localeOfSignup } from '@/i18n/locale';
import { getServerTranslator } from '@/i18n/server';
import { INSTANCE_NAME } from '@/lib/site-config';
import { loadPublicSignup } from '@/services/signups.cached';

/**
 * The picture a link preview shows for a signup (iMessage, WhatsApp, Slack):
 * its title large, under the site's mark, so a shared link reads as a card
 * rather than a bare line. Drawn per signup on request. A signup that isn't
 * live gets the same card with the site's name alone, so the image says no
 * more than the page does. A route rather than an `opengraph-image` file, so
 * only the signup page names it (`shareImage` in ../page.tsx): the
 * edit and unsubscribe pages under this segment keep the site's image.
 */
const size = { width: 1200, height: 630 };

const BRAND = '#1f6feb';
/** The letters on the site's mark, as in src/app/icon.svg. A logo, not text to translate. */
const MARK = 'OS';

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const result = await loadPublicSignup(slug);
  const title = result.ok ? result.value.title : INSTANCE_NAME;
  // The button's word, in the signup's language, as on its page.
  const t = getServerTranslator(
    localeOfSignup(result.ok ? result.value.settings.locale : undefined),
    'participant.dialog',
  );
  const fontSize = title.length > 60 ? 64 : title.length > 30 ? 80 : 96;

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '72px 80px',
        background: 'linear-gradient(135deg, #f5f8ff 0%, #ffffff 60%)',
        color: '#0f172a',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
        <div
          style={{
            width: 88,
            height: 88,
            borderRadius: 20,
            background: BRAND,
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 48,
            fontWeight: 700,
          }}
        >
          {MARK}
        </div>
        <div style={{ fontSize: 40, fontWeight: 600, color: '#475569' }}>{INSTANCE_NAME}</div>
      </div>
      <div
        style={{
          display: 'flex',
          fontSize,
          fontWeight: 700,
          lineHeight: 1.1,
          letterSpacing: '-0.02em',
          maxHeight: 330,
          overflow: 'hidden',
        }}
      >
        {title}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div
          style={{
            display: 'flex',
            background: BRAND,
            color: '#ffffff',
            fontSize: 36,
            fontWeight: 600,
            padding: '14px 32px',
            borderRadius: 999,
          }}
        >
          {t('signUp')}
        </div>
      </div>
    </div>,
    size,
  );
}
