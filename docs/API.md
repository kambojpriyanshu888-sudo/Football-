# API reference

All routes return JSON unless stated otherwise. The browser calls these routes from the same origin as the frontend.

## Football

`GET /api/football?type=<type>`

Supported scoreboard types:

| Type | Description |
| --- | --- |
| `live` | Matches currently in progress. The broad ScoreWizard feed is preferred. |
| `upcoming` | Scheduled matches on the selected date and following seven days. |
| `recent` | Completed matches over a short recent date range. |
| `scores` | Scoreboard events for the selected date. |

Common optional query parameters:

- `date`: date in `YYYYMMDD` or `YYYY-MM-DD` form. The default is the current date in Asia/Kolkata.
- `league`: competition slug, such as `eng.1`.
- `country`: country/region filter when supported by the returned feed.

Other types are forwarded to the legacy service to preserve existing team, club, squad, standings, player and search functionality.

### Example

```bash
curl "http://localhost:3000/api/football?type=live"
curl "http://localhost:3000/api/football?type=upcoming&date=20261231"
```

A successful empty `events` array means the provider returned no events matching the selected filters. A `502` response means the upstream service could not be reached.

## Media

`GET /api/media`

Returns the connected news and video feed. The handler currently proxies the legacy ScoreWizard media endpoint. Set `SCOREWIZARD_MEDIA_API_URL` to use a different compatible endpoint.

## External providers

- ESPN soccer scoreboard API: `https://site.api.espn.com/apis/site/v2/sports/soccer/<league>/scoreboard`
- ScoreWizard legacy feed: configured through `SCOREWIZARD_FOOTBALL_API_URL` and `SCOREWIZARD_MEDIA_API_URL`

Provider availability, rate limits, response formats and terms can change. Treat upstream response data as external data, not as application configuration.
