const LEAGUES = [
  {slug:"eng.1",name:"Premier League",country:"England"},
  {slug:"uefa.champions",name:"UEFA Champions League",country:"Europe"},
  {slug:"uefa.europa",name:"UEFA Europa League",country:"Europe"},
  {slug:"uefa.europa.conf",name:"UEFA Conference League",country:"Europe"},
  {slug:"esp.1",name:"LaLiga",country:"Spain"},
  {slug:"ita.1",name:"Serie A",country:"Italy"},
  {slug:"ger.1",name:"Bundesliga",country:"Germany"},
  {slug:"fra.1",name:"Ligue 1",country:"France"},
  {slug:"por.1",name:"Primeira Liga",country:"Portugal"},
  {slug:"ned.1",name:"Eredivisie",country:"Netherlands"},
  {slug:"usa.1",name:"Major League Soccer",country:"USA"},
  {slug:"ind.1",name:"Indian Super League",country:"India"},
  {slug:"ind.2",name:"I-League",country:"India"},
  {slug:"sco.1",name:"Scottish Premiership",country:"Scotland"},
  {slug:"bra.1",name:"Campeonato Brasileiro Série A",country:"Brazil"},
  {slug:"afc.cup",name:"AFC Champions League",country:"Asia"}
];

const API_ROOT = "https://site.api.espn.com/apis/site/v2/sports/soccer/";
const LEGACY_API = process.env.SCOREWIZARD_FOOTBALL_API_URL ||
  "https://scorewizard-b2b4varhi-kambojpriyanshu888-2078.vercel.app/api/football";
const cache = new Map();

function istDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date()).replace(/-/g, "");
}

function normalizeDate(value) {
  const date = String(value || "").replace(/-/g, "");
  return /^\d{8}$/.test(date) ? date : istDate();
}

function shiftDate(value, offset) {
  const date = new Date(Date.UTC(
    Number(value.slice(0, 4)),
    Number(value.slice(4, 6)) - 1,
    Number(value.slice(6, 8)) + offset
  ));
  return date.getUTCFullYear() +
    String(date.getUTCMonth() + 1).padStart(2, "0") +
    String(date.getUTCDate()).padStart(2, "0");
}

function eventState(event) {
  const competition = (event.competitions || [])[0] || {};
  const status = competition.status || event.status || {};
  return String((status.type && status.type.state) || status.state || "").toLowerCase();
}

function eventTimestamp(event) {
  const competition = (event.competitions || [])[0] || {};
  return Date.parse(competition.date || event.date || "") || 0;
}

async function fetchLeagueDay(league, date) {
  const url = API_ROOT + encodeURIComponent(league.slug) + "/scoreboard?dates=" + date;
  const response = await fetch(url, {
    headers: {Accept: "application/json", "User-Agent": "ScoreWizard/1.0"},
    signal: AbortSignal.timeout(9000)
  });
  if (!response.ok) throw new Error("Scoreboard provider returned " + response.status);
  const body = await response.json();
  return (Array.isArray(body.events) ? body.events : []).map(event => ({
    ...event,
    _scorewizardLeague: league.slug,
    _scorewizardLeagueName: league.name,
    _scorewizardCountryName: league.country
  }));
}

async function runLimited(tasks, limit) {
  const results = new Array(tasks.length);
  let next = 0;

  async function worker() {
    while (true) {
      const index = next++;
      if (index >= tasks.length) return;
      try {
        results[index] = {ok: true, events: await tasks[index]()};
      } catch (error) {
        results[index] = {ok: false, error: String(error && error.message || error)};
      }
    }
  }

  await Promise.all(Array.from({length: Math.min(limit, tasks.length)}, worker));
  return results;
}

async function proxyLegacy(query, res) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) value.forEach(item => params.append(key, String(item)));
    else if (value !== undefined && value !== null) params.set(key, String(value));
  }

  const response = await fetch(LEGACY_API + "?" + params.toString(), {
    headers: {Accept: "application/json"},
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("Legacy football service returned " + response.status);

  const data = await response.json();
  res.setHeader("Cache-Control", "no-store, max-age=0");
  return res.status(200).json(data);
}

function applyFilters(events, query) {
  let filtered = events;
  const league = String(query.league || "").trim().toLowerCase();
  const country = String(query.country || "").trim().toLowerCase();

  if (league && league !== "all" && league !== "all leagues & cups") {
    filtered = filtered.filter(event =>
      String(event._scorewizardLeague || "").toLowerCase() === league
    );
  }

  if (country && country !== "all" && country !== "all countries") {
    filtered = filtered.filter(event =>
      String(event._scorewizardCountryName || "").toLowerCase() === country
    );
  }

  return filtered;
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({error: "Method not allowed"});
  }

  const query = req.query || {};
  const type = String(query.type || "scores").toLowerCase();

  // The broad ScoreWizard feed covers competitions missing from some
  // single-league scoreboards. Keep it as the primary live source.
  if (type === "live") {
    try {
      return await proxyLegacy(query, res);
    } catch (_) {
      // Continue to the ESPN fallback below if the broad feed is unavailable.
    }
  }

  // Keep clubs, squads, player search, standings, news and other
  // non-scoreboard features connected to the existing ScoreWizard service.
  if (!["live", "upcoming", "recent", "scores"].includes(type)) {
    try {
      return await proxyLegacy(query, res);
    } catch (error) {
      return res.status(502).json({
        error: "The football data service is temporarily unavailable.",
        detail: String(error && error.message || error)
      });
    }
  }

  const date = normalizeDate(query.date);
  const cacheKey = type + ":" + date + ":" + String(query.league || "") + ":" + String(query.country || "");
  const cached = cache.get(cacheKey);
  const ttl = type === "live" ? 15000 : 90000;

  if (cached && Date.now() - cached.createdAt < ttl) {
    res.setHeader("Cache-Control", "public, s-maxage=15, stale-while-revalidate=30");
    return res.status(200).json(cached.value);
  }

  let offsets = [0];
  if (type === "live") offsets = [-1, 0];
  if (type === "upcoming") offsets = [0, 1, 2, 3, 4, 5, 6, 7];
  if (type === "recent") offsets = [-3, -2, -1, 0];

  const tasks = [];
  for (const offset of offsets) {
    const day = shiftDate(date, offset);
    for (const league of LEAGUES) tasks.push(() => fetchLeagueDay(league, day));
  }

  const results = await runLimited(tasks, 16);
  const successful = results.filter(item => item && item.ok);

  if (successful.length === 0) {
    return res.status(502).json({
      error: "The football scoreboard provider could not be reached.",
      provider: "ESPN",
      checkedAt: new Date().toISOString()
    });
  }

  const uniqueEvents = new Map();
  for (const result of successful) {
    for (const event of result.events) {
      const id = String(event.id || event.uid || event.name);
      if (!uniqueEvents.has(id)) uniqueEvents.set(id, event);
    }
  }

  let events = Array.from(uniqueEvents.values());
  if (type === "live") events = events.filter(event => eventState(event) === "in");
  if (type === "upcoming") events = events.filter(event =>
    eventState(event) === "pre" && eventTimestamp(event) > Date.now()
  );
  if (type === "recent") events = events.filter(event => eventState(event) === "post");

  events = applyFilters(events, query);
  events.sort((a, b) => type === "recent"
    ? eventTimestamp(b) - eventTimestamp(a)
    : eventTimestamp(a) - eventTimestamp(b)
  );

  const value = {
    events,
    checkedAt: new Date().toISOString(),
    provider: "ESPN",
    competitionsChecked: LEAGUES.length,
    successfulRequests: successful.length,
    failedRequests: results.length - successful.length
  };

  cache.set(cacheKey, {createdAt: Date.now(), value});
  res.setHeader("Cache-Control", "public, s-maxage=15, stale-while-revalidate=30");
  return res.status(200).json(value);
};
