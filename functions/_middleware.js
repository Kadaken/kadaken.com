// The version beside a download button is written into the page as it is
// served, not fetched by the browser afterwards.
//
// The words in the HTML were hand-kept and drifted: the CodeOp buttons read
// v4.0.0-beta+13 while the file they handed over was beta+31 -- eighteen
// releases apart. A script filled them in correctly on load, so the number was
// right for anyone whose browser ran it and reached /versions, and wrong for
// everyone else, including for the moment before the fetch returned. That is
// what was being read off the screen.
//
// Rewriting here removes the window entirely. The page arrives correct.
//
// It cannot make the page worse: if the labels cannot be read the response is
// passed through untouched, and the words already in the HTML stand.

// L8 (29 Nov 2026): Cloudflare Pages sends "Access-Control-Allow-Origin: *"
// on everything, which lets any other site read any page here. Only these
// paths are meant to be read from elsewhere; every other response drops it.
const SHARED = new Set(["/downloads", "/crews-update.json", "/awbn-update.json", "/wayfinder-update.json"]);

export async function onRequest(context) {
  const response = await fillLabels(context);
  if (SHARED.has(new URL(context.request.url).pathname)) return response;
  if (!response.headers.has("access-control-allow-origin")) return response;
  const out = new Response(response.body, response);
  out.headers.delete("access-control-allow-origin");
  return out;
}

async function fillLabels(context) {
  const response = await context.next();
  const type = response.headers.get("content-type") || "";
  if (!type.includes("text/html")) return response;

  let labels;
  try {
    const url = new URL("/versions", context.request.url);
    labels = await (
      await fetch(url, { cf: { cacheTtl: 60, cacheEverything: true } })
    ).json();
  } catch (_) {
    return response;
  }
  if (!labels || typeof labels !== "object") return response;

  return new HTMLRewriter()
    .on("[data-fill]", {
      element(el) {
        const text = labels[el.getAttribute("data-fill")];
        if (text) el.setInnerContent(text);
      },
    })
    .on("[data-news]", {
      element(el) {
        const index = Number(el.getAttribute("data-news"));
        const news = Array.isArray(labels.news) ? labels.news[index] : null;
        if (!news || typeof news.text !== "string") return;
        el.setInnerContent(news.text);
        if (typeof news.href === "string") el.setAttribute("href", news.href);
      },
    })
    .transform(response);
}
