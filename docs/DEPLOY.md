# Deploying Manna Projects

The app is a static bundle plus a tiny reverse proxy. The proxy is not optional:
Frappe's session cookie is `Secure; HttpOnly; SameSite=Lax`, so the browser only sends it
to the origin that set it. The app must therefore be served from the same origin that
talks to ERPNext. In development Vite does this; in production the Cloudflare Pages
Functions in `functions/` do.

## Cloudflare Pages (recommended)

1. Create a Pages project from this repository (or upload `dist/` with Wrangler).
2. Build settings: build command `npm run build`, output directory `dist`.
3. Environment variable (Production and Preview): `ERP_URL = https://mannarubber.m.frappe.cloud`.
   The proxy reads it at request time, so staging can point elsewhere without a rebuild.
4. Deploy. The `functions/` folder is picked up automatically and handles `/api/*`,
   `/files/*` and `/private/*`; `public/_redirects` sends every other path to `index.html`
   for React Router.
5. Optional: attach a custom domain (for example `projects.mannarubber.com`).

`.env.production` keeps `VITE_ERP_URL` empty on purpose so the browser calls this host's
own `/api`, which the Functions forward to ERPNext.

### Local check of the production setup

```bash
npm run build
npm run pages:dev        # http://localhost:8788 with the Functions proxy
```

## Any other host

Serve `dist/` and put a reverse proxy in front that forwards `/api`, `/files` and
`/private` to the ERPNext site with these rules (see `functions/_proxy.js`):

- forward the method, body and headers, but set `Origin` and `Referer` to the ERPNext URL;
- pass every `Set-Cookie` back unchanged except for any `Domain=` attribute, which must be
  stripped so the cookie binds to your host;
- never cache responses (`Cache-Control: no-store`).

Nginx example:

```nginx
location ~ ^/(api|files|private)/ {
  proxy_pass https://mannarubber.m.frappe.cloud;
  proxy_set_header Host mannarubber.m.frappe.cloud;
  proxy_set_header Origin https://mannarubber.m.frappe.cloud;
  proxy_set_header Referer https://mannarubber.m.frappe.cloud/;
  proxy_cookie_domain ~.* $host;
  proxy_cache off;
}
location / { try_files $uri /index.html; }
```

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Sign-in succeeds, then every request is signed out | The app is not behind the proxy, or the proxy drops `Set-Cookie`. Check that `/api/method/frappe.auth.get_logged_user` returns your email from the browser. |
| HTTP 400 `CSRFTokenError` on a write | The Frappe session has no CSRF token (created via the API). Sign out and in again. |
| HTTP 403 with `session_expired: 1` | The session timed out (170 h on the live site). The app redirects to the sign-in page. |
| Attachments or avatars do not load | `/files` and `/private` are not proxied. |
| Deep links give a 404 | The host is missing the SPA fallback (`public/_redirects` on Pages, `try_files` on Nginx). |
