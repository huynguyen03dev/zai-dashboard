# Z.AI Usage Dashboard

A single-page static dashboard for Z.AI usage & plan limits, deployed on
**Cloudflare Pages**. The API token is kept **server-side** inside a Pages
Function proxy — it never reaches the browser.

```
index.html                  # the static dashboard (Chart.js via CDN)
functions/api/[[path]].js   # proxy: /api/* -> https://api.z.ai/api/* (adds token)
```

## How the key stays secret

The browser calls `/api/...` on its own origin. The Pages Function catches it,
attaches `Authorization: Bearer <ZAI_TOKEN>` (a secret) and forwards to
`api.z.ai`. This also fixes CORS and the forbidden-header problem you get when
calling `api.z.ai` directly from a browser.

## Run locally

```bash
cp .dev.vars.example .dev.vars   # then paste your real token into .dev.vars
npx wrangler pages dev .
# open the printed http://localhost:8788
```

## Deploy

### Option A — via CLI (quickest)

```bash
# 1. Create the project + upload files
npx wrangler pages deploy . --project-name zai-dashboard

# 2. Store the token as a secret (encrypted, not in code)
npx wrangler pages secret put ZAI_TOKEN --project-name zai-dashboard
#    paste the token value when prompted (no "Bearer " prefix)

# 3. Redeploy so the function picks up the secret
npx wrangler pages deploy . --project-name zai-dashboard
```

### Option B — via Git (auto-deploy on push)

1. Push this folder to a GitHub/GitLab repo.
2. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git**.
3. Build settings: **Framework preset = None**, Build command = *(empty)*,
   Build output directory = `/`.
4. **Settings → Environment variables → add `ZAI_TOKEN`** (mark as *Secret*),
   for the Production environment, then redeploy.

## Map to your subdomain

Since your domain is already on Cloudflare:

1. Pages project → **Custom domains → Set up a custom domain**.
2. Enter e.g. `dashboard.yourdomain.com`.
3. Cloudflare adds the DNS record and issues SSL automatically. Done.

## Lock it down (recommended — just you)

Add **Cloudflare Access** so only you can open it (free, no code):

1. Cloudflare dashboard → **Zero Trust → Access → Applications → Add**.
2. Type **Self-hosted**, domain = your subdomain.
3. Policy: **Allow**, rule = *Emails* → your email (e.g. login via one-time PIN).

Now every visit requires you to log in before the dashboard — and therefore the
proxy — is reachable.
