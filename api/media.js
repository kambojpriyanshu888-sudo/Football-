const DEFAULT_MEDIA_API =
  "https://scorewizard-b2b4varhi-kambojpriyanshu888-2078.vercel.app/api/media";

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({error: "Method not allowed"});
  }

  const upstream = process.env.SCOREWIZARD_MEDIA_API_URL || DEFAULT_MEDIA_API;

  try {
    const response = await fetch(upstream, {
      headers: {Accept: "application/json"},
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      return res.status(502).json({error: "The media provider is temporarily unavailable."});
    }

    const data = await response.json();
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json(data);
  } catch (error) {
    return res.status(502).json({
      error: "Unable to load the football media feed.",
      detail: String(error && error.message || error)
    });
  }
};
