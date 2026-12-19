module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "method_not_allowed" });
  }

  const endpoint = process.env.BOT_API_URL;
  const secret = process.env.SITE_API_SECRET;

  if (!endpoint || !secret) {
    console.error("Diagnostic proxy is not configured: BOT_API_URL or SITE_API_SECRET is missing.");
    return res.status(503).json({ ok: false, error: "service_unavailable" });
  }

  try {
    const payload = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return res.status(400).json({ ok: false, error: "invalid_payload" });
    }

    const rawClientIp = req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "";
    const clientIp = Array.isArray(rawClientIp) ? rawClientIp[0] : String(rawClientIp).split(",")[0].trim();

    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Site-Secret": secret,
        "X-Client-IP": clientIp
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000)
    });

    const responseText = await upstream.text();
    let result;
    try {
      result = JSON.parse(responseText);
    } catch (_) {
      console.error("Diagnostic upstream returned a non-JSON response:", upstream.status);
      return res.status(502).json({ ok: false, error: "upstream_error" });
    }

    if (!upstream.ok) {
      return res.status(upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502)
        .json({ ok: false, error: result.error || "upstream_error" });
    }

    return res.status(200).json(result);
  } catch (error) {
    console.error("Diagnostic proxy request failed:", error.message);
    return res.status(502).json({ ok: false, error: "upstream_unavailable" });
  }
};
