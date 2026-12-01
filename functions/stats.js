// The download numbers, readable from a phone.
//
// Not linked from anywhere and marked noindex — it is not secret, just quiet.
// If it should ever be truly private, the fix is a token check here, not
// hiding the address.

// Cached at the edge for five minutes.
//
// Both of these sweep KV with kv.list() and then read every key they find. On
// 13 September 2026 Cloudflare warned that the account had hit 90% of its daily
// KV operation limit. Nothing here changes minute to minute, so five minutes of
// cache turns a burst of requests into one set of KV operations.
const CACHE_TTL = 300;

export async function onRequestGet({ env }) {
  const kv = env.KADAKEN_STATS;
  if (!kv) {
    return page("<p class=\"alt\">The counter is not connected yet.</p>");
  }

  const read = async (k) => parseInt((await kv.get(k)) || "0", 10);
  const [appimage, deb, tarball, total, people, last] = await Promise.all([
    read("file:appimage"), read("file:deb"), read("file:tarball"),
    read("total"), read("people"), kv.get("last"),
  ]);
  const codeop = (await read("file:codeop-windows"))
    + (await read("file:codeop-linux"))
    + (await read("file:codeop-appimage"));
  const feed = JSON.parse((await kv.get("recent")) || "[]");

  const days = (await kv.list({ prefix: "day:" })).keys.map((k) => k.name).sort().reverse();
  const recent = [];
  for (const name of days.slice(0, 14)) {
    recent.push([name.slice(4), await read(name)]);
  }

  const countries = (await kv.list({ prefix: "country:" })).keys.map((k) => k.name);
  const places = [];
  for (const name of countries) places.push([name.slice(8), await read(name)]);
  places.sort((a, b) => b[1] - a[1]);
  // Small countries are pooled (29 Nov 2026): a country with one or two
  // downloads can point at one person. Under MIN_SHOWN goes into "Other".
  const MIN_SHOWN = 10;
  const shown = places.filter(([, v]) => v >= MIN_SHOWN);
  const pooled = places.filter(([, v]) => v < MIN_SHOWN);
  if (pooled.length) {
    shown.push([`Other (${pooled.length} places)`, pooled.reduce((t, [, v]) => t + v, 0)]);
  }

  const rows = (pairs) =>
    pairs.length
      ? pairs.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join("")
      : '<tr><td colspan="2">Nothing yet.</td></tr>';

  return page(`
      <section class="thing">
        <div class="head"><h2>Downloads</h2><span class="chip live">${total} total</span></div>
        <table class="tally">
          <tr><td><b>Different people</b></td><td><b>${people}</b></td></tr>
          <tr><td>Crews &middot; AppImage</td><td>${appimage}</td></tr>
          <tr><td>Crews &middot; .deb</td><td>${deb}</td></tr>
          <tr><td>Crews &middot; .tar.gz</td><td>${tarball}</td></tr>
          <tr><td>CodeOp</td><td>${codeop}</td></tr>
        </table>
        <p class="alt">Last one: ${last ? esc(last.slice(0, 10)) : "none yet"}</p>
      </section>

      <section class="thing">
        <h2>The last few</h2>
        <table class="tally">${
          feed.length
            ? feed.slice(0, 15).map((e) =>
                // Day only and no country per row (25 Nov 2026): at this
                // volume a minute and a country together can point at one
                // person. Countries stay in the totals below.
                `<tr><td>${esc(String(e.at || "").slice(0, 10))}` +
                ` &middot; ${esc(e.file || "?")}</td>` +
                `<td>${e.first ? "<b>new person</b>" : "seen before"}</td></tr>`
              ).join("")
            : '<tr><td colspan="2">Nothing yet.</td></tr>'
        }</table>
        <p class="alt">
          "New person" means an address this site has never served before. The
          address itself is never stored &mdash; only a one-way fingerprint of
          it, which is enough to say "seen before" and not enough to say who.
        </p>
      </section>

      <section class="thing">
        <h2>By day</h2>
        <table class="tally">${rows(recent)}</table>
      </section>

      <section class="thing">
        <h2>By country</h2>
        <table class="tally">${rows(shown)}</table>
      </section>

      <section class="thing">
        <p class="alt">
          Counts downloads that go through the buttons on this site. Someone
          hitting a /download/ address directly is not counted, and neither is
          anything taken from GitHub.
        </p>
      </section>`);
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function page(body) {
  return new Response(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Downloads | Kadaken</title>
    <meta name="robots" content="noindex" />
    <link rel="stylesheet" href="/kadaken.css" />
  </head>
  <body class="kadaken">
    <div class="sky"></div>
    <div class="floor"></div>
    <div class="veil"></div>
    <header>
      <div class="wrap">
        <a class="name" href="/">KADAKEN</a>
        <span class="tag">Downloads</span>
      </div>
    </header>
    <main class="wrap">
      <section class="intro"><h1>Download counter</h1></section>
${body}
    </main>
    <footer><div class="wrap"><a href="/">Back to Kadaken</a></div></footer>
  </body>
</html>`, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // Was no-store. This page sweeps KV with kv.list() and reads every key it
      // finds, and on 13 September 2026 the account hit 90% of its daily KV
      // operation limit. Five minutes stale is fine for a counter.
      "cache-control": `public, max-age=${CACHE_TTL}`,
      "x-robots-tag": "noindex",
    },
  });
}
