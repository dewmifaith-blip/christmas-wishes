import { getStore } from "@netlify/blobs";

const MAX_NAME = 40;
const MAX_TEXT = 400;
const MAX_BODY = 4000;

const reply = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

// Plain text only: strip control characters and cap the length.
const clean = (value, max) =>
  String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, max);

export default async (req) => {
  const store = getStore("wishes");

  if (req.method === "GET") {
    const { blobs } = await store.list();
    // Keys start with a zero-padded timestamp, so a reverse sort gives newest first.
    const keys = blobs.map((b) => b.key).sort().reverse().slice(0, 300);
    const wishes = await Promise.all(
      keys.map(async (key) => {
        const w = await store.get(key, { type: "json" });
        return w ? { id: key, name: w.name, text: w.text, at: w.at } : null;
      })
    );
    return reply({ wishes: wishes.filter(Boolean) });
  }

  if (req.method === "POST") {
    if (Number(req.headers.get("content-length") || 0) > MAX_BODY) {
      return reply({ error: "That wish is too long." }, 413);
    }

    let parsed;
    try {
      parsed = await req.json();
    } catch {
      return reply({ error: "Something went wrong. Try again." }, 400);
    }
    const body = parsed && typeof parsed === "object" ? parsed : {};

    // Hidden honeypot field: people leave it empty, bots often fill it.
    if (body.website) return reply({ ok: true }, 201);

    const name = clean(body.name, MAX_NAME);
    const text = clean(body.text, MAX_TEXT);
    if (!name) return reply({ error: "Add your name so people know who wrote it." }, 400);
    if (!text) return reply({ error: "Write a wish first." }, 400);

    const at = Date.now();
    const key = `${String(at).padStart(15, "0")}-${crypto.randomUUID().slice(0, 8)}`;
    await store.setJSON(key, { name, text, at });
    return reply({ ok: true, id: key }, 201);
  }

  return reply({ error: "Method not allowed." }, 405);
};

export const config = { path: "/api/wishes" };
