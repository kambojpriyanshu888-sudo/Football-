# ScoreWizard ⚽🪄

A football platform for following live matches, fixtures, results, competitions, clubs, news and video highlights — presented in a dark, wizard-inspired interface.

**Live website:** https://scorewizard-kambojpriyanshu888-2078.vercel.app  
**Repository:** https://github.com/kambojpriyanshu888-sudo/Football-

## What is ScoreWizard?

ScoreWizard brings football information together in one place. It is a responsive web experience with a custom dark theme, a wizard-inspired visual identity and a football-stadium background.

### Main features

- **Live scores** — follow matches that are currently in progress.
- **Fixtures and results** — browse upcoming matches and completed games.
- **Competitions** — explore domestic leagues and international cups.
- **Teams and clubs** — browse clubs, team profiles and available squad information.
- **Football news** — read stories from the connected media feed.
- **Videos and highlights** — discover match-related video content and official publisher embeds.
- **Responsive interface** — layouts and navigation designed for desktop and mobile screens.

Match availability depends on provider coverage and the competitions they support. Some features require an internet connection.

## Project structure

```text
Football-/
├── index.html                 # Complete browser interface (HTML/CSS/JS bundle)
├── api/
│   ├── football.js            # Football scoreboards and compatibility routes
│   └── media.js               # News/video feed proxy
├── home-background.webp       # Main stadium wallpaper
├── scorewizard-background.webp
├── witch-hat-brown.webp       # ScoreWizard wizard-hat logo
├── manifest.webmanifest       # Web app metadata
├── sw.js                      # Service worker
├── docs/
│   ├── PROJECT_OVERVIEW.md    # Features and product concepts
│   ├── ARCHITECTURE.md        # Frontend, APIs and data flow
│   ├── LOCAL_SETUP.md         # Local development instructions
│   └── API.md                 # API route documentation
├── .github/workflows/
│   └── import-deployed-site.yml
├── .env.example
├── .gitignore
├── package.json
└── vercel.json
```

### Frontend source note

The current production interface is delivered as one self-contained `index.html` bundle with its styles and browser-side logic. That exact deployed frontend and its static assets have been imported into this repository. It has not yet been refactored into separate component files; keep changes focused and preserve the existing page behaviour when editing it.

## Getting started

### Requirements

- Node.js 20 or newer (LTS recommended)
- npm
- Git
- Internet access for external football and media data

### 1. Clone the repository

```bash
git clone https://github.com/kambojpriyanshu888-sudo/Football-.git
cd Football-
```

### 2. Install dependencies

```bash
npm install
```

### 3. Start the full application locally

```bash
npm run dev
```

Open the local URL printed by Vercel, usually `http://localhost:3000`.

A static server such as `npx serve .` can preview the page, but it does **not** run the serverless API routes. Use the Vercel development server to test the full application.

More detail is available in [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md).

## API and data providers

The frontend calls two same-origin endpoints:

- `/api/football` — scoreboards, fixtures, results and compatibility routes for teams, clubs, standings and player lookups.
- `/api/media` — news and video feed.

The live scoreboard prefers ScoreWizard's broader existing feed and uses ESPN soccer scoreboards as a fallback. The media endpoint and non-scoreboard feature routes currently use the existing ScoreWizard legacy service as a compatibility bridge. This keeps the deployed features connected, but it means the repository is not yet fully independent of that service. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/API.md](docs/API.md).

External providers can change coverage, rate limits, response formats and terms. Do not fabricate scores or treat an empty live list as an API error.

## Deployment

The production website is hosted on Vercel:

1. Import this GitHub repository into Vercel.
2. Set the project root to the repository root (where `index.html` and `vercel.json` are located).
3. Review the project build and output settings.
4. Configure the optional environment variables described in [`.env.example`](.env.example).
5. Deploy and test the home page, football API, media API, images and navigation.

See the [Vercel deployment documentation](https://vercel.com/docs/deployments).

## Updating the imported production frontend

The GitHub Actions workflow **Import deployed ScoreWizard frontend** can refresh `index.html` and the static assets from the live website:

1. Open the repository's **Actions** tab.
2. Select **Import deployed ScoreWizard frontend**.
3. Click **Run workflow**.

The workflow commits the fetched frontend and assets to the default branch. Review the generated diff after each import.

## Contributing

1. Fork the repository.
2. Create a branch: `git checkout -b feature/your-change`.
3. Make a focused change and test it on desktop and mobile.
4. Check that existing sections still work.
5. Commit with a clear message: `git commit -m "feat: describe your change"`.
6. Push your branch and open a pull request.

Include screenshots for visible UI changes and describe any API/provider changes.

## Reporting a problem

When opening an issue, include the page or feature affected, steps to reproduce it, browser/device details and screenshots or console/network errors. Remove private information before sharing logs.

## Credits

ScoreWizard was developed with AI-assisted development, including ChatGPT, and deployed using Vercel. The project direction and repository are maintained by the project owner.

## License

No open-source license has been added. Until a license is chosen and committed, do not assume that the source code is available for reuse, redistribution or commercial use.
