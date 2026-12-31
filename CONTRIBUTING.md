# Contributing to ScoreWizard

Thank you for helping improve ScoreWizard.

## Before you start

1. Read the [project overview](docs/PROJECT_OVERVIEW.md).
2. Read the [architecture notes](docs/ARCHITECTURE.md).
3. Follow the [local setup guide](docs/LOCAL_SETUP.md).
4. Check existing issues and pull requests so work is not duplicated.

## Development workflow

1. Fork the repository.
2. Create a focused branch:
   ```bash
   git checkout -b feature/short-description
   ```
3. Make the smallest change that solves the problem.
4. Run the validation steps:
   ```bash
   node --check api/football.js
   node --check api/media.js
   ```
5. Test the affected feature locally with `npm run dev`.
6. Check desktop and mobile layouts.
7. Commit with a descriptive message, then open a pull request.

## Pull request checklist

- [ ] The change has one clear purpose.
- [ ] Existing Home, Matches, News, Video and Teams sections still work.
- [ ] API responses do not invent scores, fixtures or events.
- [ ] Empty data and provider errors are handled differently.
- [ ] No API keys, tokens or passwords are committed.
- [ ] Screenshots are included for visible UI changes.
- [ ] Provider changes and new configuration are documented.

## Working with the frontend

The deployed interface currently lives in one bundled `index.html` file. It contains the frontend markup, styles and browser-side logic. Avoid large unrelated rewrites. Keep the existing wizard theme, wallpaper placement and card imagery intact unless a change explicitly concerns them.

## Working with data providers

Live scores, clubs, standings, news and videos come from external services. Coverage and availability vary. Respect provider terms, rate limits, source attribution and media rights. Document any upstream service change in `docs/API.md` and `docs/ARCHITECTURE.md`.

## Reporting bugs

Include clear reproduction steps, the page affected, device/browser details and screenshots or sanitised network errors.
