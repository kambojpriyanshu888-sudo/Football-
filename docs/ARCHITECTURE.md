# Architecture

## Overview

ScoreWizard is a single-page football experience. The interface is delivered from `index.html`; serverless functions under `api/` provide data to the browser.

```text
Browser
  |
  |-- GET / ----------------------> index.html
  |-- GET /api/football?type=... -> api/football.js
  |-- GET /api/media ------------> api/media.js
  |-- GET /scorewizard-background.webp
  |-- GET /witch-hat-brown.webp
  |-- GET /home-background.webp
  |
  +-- External football data services
        |-- ScoreWizard legacy feed (broad live coverage and non-score features)
        +-- ESPN soccer scoreboards (fixture/live fallback)
```

## Frontend

The existing deployed frontend is a single HTML file with its styling and browser-side logic bundled into it. The repository import workflow downloads the current production HTML and its static assets so they can be versioned locally.

The frontend uses the `api(type, params)` helper to call `/api/football`. The media feed is loaded through `/api/media`.

## Football API

`api/football.js` handles scoreboard types:

- `live`: tries the broad ScoreWizard feed first, then uses ESPN as a fallback.
- `upcoming`: collects scheduled events over the selected date and following seven days.
- `recent`: collects completed events from the previous three days and the selected date.
- `scores`: retrieves events for the selected date.
- Other feature types (for example clubs, standings, player details and search) are forwarded to the legacy ScoreWizard data service.

The ESPN fallback covers the competitions listed in the source file. Coverage is not universal; match availability depends on provider schedules and response quality.

## Media API

`api/media.js` forwards the current media feed from the legacy ScoreWizard service. This is a compatibility bridge, not a fully independent replacement for the original news/video ingestion implementation. The upstream can be changed through `SCOREWIZARD_MEDIA_API_URL`.

## Caching and refresh

The football endpoint uses short in-memory caching for scoreboards. Live data is cached for approximately 15 seconds; fixture and results queries use a longer cache. The browser also refreshes live data periodically.

## Deployment

Vercel serves the root HTML and static assets and deploys files inside `api/` as serverless functions. The `vercel.json` file contains the SPA fallback and service-worker cache headers.
