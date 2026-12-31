# Local setup

## Requirements

- Node.js 22 or newer
- npm
- Git
- Internet access to reach the external football and media services

## 1. Clone

```bash
git clone https://github.com/kambojpriyanshu888-sudo/Football-.git
cd Football-
```

## 2. Install dependencies

```bash
npm install
```

The Vercel CLI is installed as a development dependency.

## 3. Configure

Copy the example environment file if you need to use a different media or football API:

```bash
cp .env.example .env.local
```

Default upstream URLs are set in the API files. Do not put private credentials in source control.

## 4. Run locally

```bash
npm run dev
```

Open the local URL printed by Vercel (usually `http://localhost:3000`).

A simple static server can preview `index.html`, but it does not run the API routes. Use `vercel dev` to test the full application.

## 5. Verify

Check these paths in your browser:

- `/` — homepage
- `/api/football?type=live` — live feed
- `/api/football?type=upcoming` — upcoming fixtures
- `/api/football?type=recent` — recent results
- `/api/media` — news/video feed

A response with no live events can be valid when no supported competition is currently in progress. A provider error should not be treated as an empty match list.

## Troubleshooting

- **API 502:** Check connectivity to the upstream provider and inspect the Vercel function logs.
- **Missing matches:** Confirm the selected date, competition filters and provider coverage.
- **Images missing:** Confirm the static files are present at the repository root and are deployed.
- **Old interface after deployment:** Hard-refresh the browser and check whether the service worker has an older cached version.
