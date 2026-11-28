// Copies the untouched build into place and swaps each build-time
// placeholder for its value from the environment. Run by the entrypoint on
// every start, before the app. Values go into JavaScript strings and HTML, so
// characters that could end either are dropped.
import { cpSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const clean = (v) => (v ?? '').replace(/["'`\\<>\r\n]/g, '').trim();
const origin = (v) => clean(v).replace(/\/+$/, '');
const bare = (v) => origin(v).replace(/^https?:\/\//, '');

const swaps = [
  ['__OSU_INSTANCE_NAME__', clean(process.env.NEXT_PUBLIC_INSTANCE_NAME) || 'OpenSignup'],
  ['osu-support-email@osu-placeholder.invalid', clean(process.env.NEXT_PUBLIC_SUPPORT_EMAIL)],
  ['https://osu-source-url.invalid', origin(process.env.NEXT_PUBLIC_SOURCE_URL)],
  ['__OSU_GOVERNING_LAW__', clean(process.env.NEXT_PUBLIC_GOVERNING_LAW)],
  [
    '__OSU_OPERATOR_NAME__',
    clean(process.env.NEXT_PUBLIC_OPERATOR_NAME) || 'the operator of this instance',
  ],
  ['https://osu-app-url.invalid', origin(process.env.NEXT_PUBLIC_APP_URL)],
  // Some pages show an address without its scheme ("github.com/you/repo").
  // After the full addresses above, so these only catch what's left.
  ['osu-source-url.invalid', bare(process.env.NEXT_PUBLIC_SOURCE_URL)],
  ['osu-app-url.invalid', bare(process.env.NEXT_PUBLIC_APP_URL)],
];

const app = '/app';
rmSync(join(app, '.next'), { recursive: true, force: true });
cpSync(join(app, '.next-template'), join(app, '.next'), { recursive: true });
cpSync(join(app, 'server.js-template'), join(app, 'server.js'));

const TEXT = /\.(js|mjs|cjs|json|html|rsc|body|meta|txt|map|xml)$/;
let changed = 0;
function walk(path) {
  const st = statSync(path);
  if (st.isDirectory()) {
    for (const entry of readdirSync(path)) walk(join(path, entry));
    return;
  }
  if (!TEXT.test(path)) return;
  const before = readFileSync(path, 'utf8');
  let after = before;
  for (const [from, to] of swaps) after = after.split(from).join(to);
  if (after !== before) {
    writeFileSync(path, after);
    changed++;
  }
}
walk(join(app, '.next'));
walk(join(app, 'server.js'));
console.log(`opensignup: filled settings into ${changed} files`);
