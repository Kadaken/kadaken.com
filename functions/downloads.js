// The download numbers as plain data, for something else to watch.
//
// /stats is the page a person reads. This is the same figures without the
// page around them, so a program can ask "has anything happened since I last
// looked?" and say so. Asked for: "some kind of system in place that alerts me
// when someone has downloaded from the website, and a counter to how many
// downloads, not just for Crews but for anything."
//
// No secret guards it. It is a count of public downloads, and hiding it behind
// a token would mean putting that token in whatever does the watching.

// Cached at the edge for five minutes.
//
// Both of these sweep KV with kv.list() and then read every key they find. On
// 13 September 2026 Cloudflare warned that the account had hit 90% of its daily
// KV operation limit. Nothing here changes minute to minute, so five minutes of
// cache turns a burst of requests into one set of KV operations.
const CACHE_TTL = 300;

export async function onRequestGet({ env }) {
  const kv = env.KADAKEN_STATS;
  const empty = { ok: false, error: "counter not connected" };
  if (!kv) return json(empty, 503);

  const count = (value) => parseInt(value || "0", 10);
  const collect = async (prefix) => {
    const { keys } = await kv.list({ prefix });
    const out = {};
    // A Workers KV bulk read accepts at most 100 keys.
    for (let start = 0; start < keys.length; start += 100) {
      const names = keys.slice(start, start + 100).map(({ name }) => name);
      const values = await kv.get(names);
      for (const name of names) {
        out[name.slice(prefix.length)] = count(values.get(name));
      }
    }
    return out;
  };
  const [files, days, countries, newPeople] = await Promise.all([
    collect("file:"), collect("day:"), collect("country:"), collect("newpeople:"),
  ]);
  // Small countries are pooled (29 Nov 2026), same rule as /stats: a country
  // with one or two downloads can point at one person.
  for (const [place, n] of Object.entries(countries)) {
    if (n < 10) {
      countries.other = (countries.other || 0) + n;
      delete countries[place];
    }
  }

  const [products, productHuman, agents, networks, summary] = await Promise.all([
    collect("product:"), collect("product-human:"), collect("agent:"), collect("network:"),
    kv.get(["total", "people", "human", "humanpeople", "last", "recent"]),
  ]);

  return json({
    ok: true,
    total: count(summary.get("total")),
    // How many DIFFERENT people, not how many downloads. Three of you testing
    // a link and three strangers finding it produce the same total; only this
    // tells them apart.
    people: count(summary.get("people")),
    // The conservative figure: a real browser on a connection that is not a
    // rented server. Safe to quote to somebody who will ask how it was
    // measured. Only counts downloads recorded after 12 September 2026.
    human: count(summary.get("human")),
    humanPeople: count(summary.get("humanpeople")),
    products,
    productHuman,
    agents,
    networks,
    newPeopleByDay: newPeople,
    // Day only (25 Nov 2026). A minute and a country together can point at one
    // person at this volume, so the public feed drops both.
    last: ((summary.get("last")) || "").slice(0, 10) || null,
    files,
    days,
    countries,
    recent: JSON.parse((summary.get("recent")) || "[]").map((e) => ({
      day: String(e.at || "").slice(0, 10),
      file: e.file, first: e.first, product: e.product, human: e.human,
    })),
  });
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      // Cache the aggregate to avoid repeating KV reads for each caller.
      "Cache-Control": `public, max-age=${CACHE_TTL}`,
      "Access-Control-Allow-Origin": "*",
    },
  });
}
