// Cloudflare Pages Function: /api/donate
// Fetches the GoFundMe campaign page server-side (avoids browser CORS),
// parses __NEXT_DATA__ -> __APOLLO_STATE__, returns live totals + top donations.
// No amounts are hardcoded here; the only fallback lives in the frontend.

const SOURCE_URL = "https://www.gofundme.com/f/help-liang-jiecais-family-after-the-brutal-brooklyn-subway";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

// Pure parser — also used by the local Node test against a saved HTML file.
export function parseGoFundMe(html) {
  if (!html || typeof html !== "string") {
    throw new Error("empty html");
  }

  // Primary path: __NEXT_DATA__ JSON
  const nextMatch = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
  );
  if (nextMatch) {
    let data;
    try {
      data = JSON.parse(nextMatch[1]);
    } catch (e) {
      throw new Error("NEXT_DATA json parse failed: " + e.message);
    }
    const apollo = data?.props?.pageProps?.__APOLLO_STATE__;
    if (apollo && typeof apollo === "object") {
      return extractFromApollo(apollo);
    }
    throw new Error("APOLLO_STATE missing in NEXT_DATA");
  }

  // Fallback path: raw __APOLLO_STATE__ embedded elsewhere in the page.
  // Look for the fundraiser money fields directly in the HTML.
  const currentMatch = html.match(
    /"currentAmount":\{"__typename":"Money","amount":(\d+),"currencyCode":"USD"\}/
  );
  const goalMatch = html.match(
    /"goalAmount":\{"__typename":"Money","amount":(\d+),"currencyCode":"USD"\}/
  );
  const countMatch = html.match(/"donationCount":(\d+)/);
  if (currentMatch && goalMatch && countMatch) {
    const topDonations = extractDonationsFromHtml(html);
    return {
      currentAmount: Number(currentMatch[1]),
      goalAmount: Number(goalMatch[1]),
      donationCount: Number(countMatch[1]),
      topDonations,
    };
  }

  throw new Error("__NEXT_DATA__ not found and fallback regex failed");
}

function extractFromApollo(apollo) {
  let fundraiser = null;
  const donations = [];

  for (const [key, value] of Object.entries(apollo)) {
    if (!value || typeof value !== "object") continue;
    if (key.startsWith("Fundraiser:") && !fundraiser) {
      fundraiser = value;
    } else if (key.startsWith("Donation:")) {
      const amount = value?.amount?.amount;
      const name = value?.name;
      if (typeof amount === "number" && typeof name === "string" && name) {
        donations.push({
          name,
          amount,
          createdAt: value.createdAt || null,
          isVerified: value.isVerified === true,
        });
      }
    }
  }

  if (!fundraiser) {
    throw new Error("Fundraiser entry not found in APOLLO_STATE");
  }
  const currentAmount = fundraiser?.currentAmount?.amount;
  const goalAmount = fundraiser?.goalAmount?.amount;
  const donationCount = fundraiser?.donationCount;
  if (typeof currentAmount !== "number" || typeof goalAmount !== "number" || typeof donationCount !== "number") {
    throw new Error("Fundraiser amounts missing in APOLLO_STATE");
  }

  donations.sort((a, b) => b.amount - a.amount);
  return {
    currentAmount,
    goalAmount,
    donationCount,
    topDonations: donations.slice(0, 15),
  };
}

// Best-effort donation extraction from raw HTML when NEXT_DATA is absent.
// Matches Donation objects in the Apollo JSON blob.
function extractDonationsFromHtml(html) {
  const out = [];
  const re = /"Donation:\d+":\{"__typename":"Donation","amount":\{"__typename":"Money","amount":(\d+),"currencyCode":"USD"\}[^}]*?"createdAt":"([^"]*)"[^}]*?"name":"((?:[^"\\]|\\.)*)"/g;
  let m;
  while ((m = re.exec(html)) !== null && out.length < 50) {
    out.push({
      name: JSON.parse('"' + m[3] + '"'),
      amount: Number(m[1]),
      createdAt: m[2],
      isVerified: false,
    });
  }
  out.sort((a, b) => b.amount - a.amount);
  return out.slice(0, 15);
}

export async function onRequest(context) {
  const { request } = context;
  const cache = caches.default;
  const cacheKey = new Request(new URL(request.url).origin + "/api/donate", request);

  // Serve a fresh-enough cached response (60s) to avoid hammering GoFundMe.
  try {
    const cached = await cache.match(cacheKey);
    if (cached) {
      return cached;
    }
  } catch (e) {
    // Cache failures must not break the endpoint.
  }

  try {
    const res = await fetch(SOURCE_URL, {
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) {
      throw new Error("GoFundMe fetch failed: HTTP " + res.status);
    }
    const html = await res.text();
    const parsed = parseGoFundMe(html);

    const body = JSON.stringify({
      ok: true,
      currentAmount: parsed.currentAmount,
      goalAmount: parsed.goalAmount,
      donationCount: parsed.donationCount,
      updatedAt: new Date().toISOString(),
      topDonations: parsed.topDonations,
      sourceUrl: SOURCE_URL,
    });

    const response = new Response(body, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, s-maxage=60, max-age=60",
      },
    });

    try {
      await cache.put(cacheKey, response.clone());
    } catch (e) {
      // Ignore cache-put failures.
    }
    return response;
  } catch (e) {
    return new Response(
      JSON.stringify({ ok: false, error: String(e && e.message ? e.message : e) }),
      {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      }
    );
  }
}
