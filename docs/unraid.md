# Run OpenSignup on Unraid

One container runs everything: the web app, the reminder worker and its own
Postgres database. It keeps all its data in one folder, so backing up
OpenSignup means backing up that folder.

The image is `ghcr.io/tcart38/opensignup:latest`. GitHub builds it from this
fork on every push to `main` (`.github/workflows/unraid-image.yml`, from
`Dockerfile.unraid`).

## Install

1. Open the Unraid terminal (the `>_` icon) and download the template:

   ```sh
   wget -O /boot/config/plugins/dockerMan/templates-user/my-OpenSignup.xml \
     https://raw.githubusercontent.com/tcart38/OpenSignup/main/unraid/opensignup.xml
   ```

2. Go to **Docker**, then **Add Container**.
3. Choose **OpenSignup** from the template list. It shows the logo and these
   fields:

   | Field            | What to put                                                                           |
   | ---------------- | ------------------------------------------------------------------------------------- |
   | Public URL       | The address people open, e.g. `https://signups.example.org`. No trailing slash.       |
   | Organizer emails | Your email. Only these addresses can sign in and make sheets. Comma-separate several. |
   | Contact email    | A public contact address for the footer.                                              |
   | Governing law    | Your jurisdiction, for the terms page.                                                |
   | Email settings   | See [Email](#email).                                                                  |
   | Data             | Defaults to `/mnt/user/appdata/opensignup`.                                           |

4. **Apply**. The first start takes a minute while it creates the database.
   The log ends with `opensignup: running on port 3000`.

To update, use **Check for Updates** on the Docker tab. Settings you change in
the template take effect on the next start: there's nothing to rebuild.

## Email

Organizers sign in with an emailed link, and participants get a confirmation
with their edit link, so the site needs a way to send email.

**Gmail (quickest):** turn on 2-step verification on the Google account, make
an App Password (Google Account, Security, App passwords), then set:

- Email transport: `smtp`
- SMTP host: `smtp.gmail.com`, port `587`
- SMTP user: the Gmail address
- SMTP password: the 16-character App Password
- Email from: `Signups <the Gmail address>`

**Resend (best delivery, needs your own domain):** verify the domain at
resend.com, then set Email transport to `resend`, the API key, and Email from
to an address on that domain.

With `console`, emails only go to the container log, which is fine for a test
but means nobody can sign in from outside.

## Put it on the internet with Cloudflare

Use a Cloudflare Tunnel (the `cloudflared` container) rather than opening a
port on your router:

1. In Cloudflare Zero Trust, create a tunnel and run its connector on Unraid.
2. Add a public hostname, e.g. `signups.example.org`, pointing to
   `http://<unraid-ip>:3000`.
3. Set **Public URL** in the template to `https://signups.example.org`.
4. Leave **Client IP header** (advanced) at `cf-connecting-ip`, so rate limits
   see each visitor's real address.

## Security

What protects what, once it's public:

- **The organizer side** (creating and managing sheets, seeing participants'
  emails) needs a sign-in by emailed link. With **Organizer emails** set, only
  those addresses can sign in. Anyone else who tries sees the usual "check
  your email" page and gets nothing, so the form doesn't reveal who's
  allowed. Leave it blank and anyone can make an account and send email
  through your mail settings, so set it.
- **Participants** never sign in. The public page shows each slot's
  sign-ups by the name people typed. Emails are never shown publicly.
- **Changing a signup** works two ways: the private link in the
  confirmation email, or **Find my signup**, which asks for the email the
  person signed up with. That email is the only proof asked for, so anyone who
  knows a participant's address can change or cancel their spot. Each IP gets
  10 tries per 10 minutes, which stops someone running a list of addresses
  against a sheet, but not someone who already knows a particular address.
- **Rate limits** also cover sign-ups (10 a minute per IP, 10 an hour per
  email), sign-in emails and edit links. Behind Cloudflare they rely on
  `CLIENT_IP_HEADER=cf-connecting-ip`. Without it, a visitor could forge the
  header that names their IP and dodge them.
- **The database** listens only inside the container, with a generated
  password. The session secret is generated on first start and kept in the
  Data folder (`auth_secret`). Keep that folder private and backed up.
- **HTTPS** is Cloudflare's job. Set Public URL to the `https://` address,
  and the session cookies are marked secure.

If you want organizer pages reachable only by you, put a Cloudflare Access
rule on `/login` and `/app`.

**Let link previews through.** Link previews (iMessage, WhatsApp, Slack,
Facebook) are fetched by bots that can't pass a Cloudflare challenge. If one is
shown, a shared link previews as a bare domain with no title or picture. Leave
Bot Fight Mode off and the security level below "I'm Under Attack".

If you screen visitors with a WAF custom rule that uses **Managed Challenge**,
exclude the preview bots and the preview images from it. iMessage fetches the
page with a user agent that names `facebookexternalhit`, then fetches the image
separately with a plain Safari one, so the image paths need their own
exception. For a rule that challenges visitors in the US, for example:

```
(ip.geoip.country eq "US"
 and not cf.client.bot
 and not http.user_agent contains "facebookexternalhit"
 and not http.user_agent contains "Twitterbot"
 and not ends_with(http.request.uri.path, "/share-image")
 and not http.request.uri.path in {"/opengraph-image.png" "/twitter-image.png"})
```

The images show only a sheet's title, so letting them through gives nothing
away.

To check, send a request the way a preview bot does. Both of these should
answer `200`, not `403` with `cf-mitigated: challenge`:

```sh
curl -sI -A "facebookexternalhit/1.1" https://your-site/s/<a-sheet>
curl -sI https://your-site/s/<a-sheet>/share-image
```

To find which rule is challenging a request, look its `cf-ray` value up under
**Security**, **Events** (filter by Ray ID).

iMessage caches each link's preview. Once you've fixed the rule, test with a
link you haven't sent before: links you already sent keep their old preview.

## Troubleshooting

If the site doesn't load, open the container's log (or run
`docker logs OpenSignup` in the Unraid terminal). Lines starting with
`opensignup: WARNING:` name each setting that's blank or can't work, and what
the container did instead. A start that fails outright waits 60 seconds before
exiting, so the error stays readable.
