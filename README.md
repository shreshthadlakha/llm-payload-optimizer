# LLM Payload Optimizer ⚡

Compress JSON payloads before sending them to LLM APIs.
Cut token usage by 40–60%. Lower API costs. Zero data sent to any server.

**Live demo:** _[add your Vercel URL here]_

---

## What it does

Paste any JSON payload. The tool runs four compression passes and outputs three things:

| Output | What it is |
|---|---|
| Compressed JSON | The smaller payload to send to your LLM |
| Decoder JS | A function to reconstruct the original shape client-side |
| LLM Prompt | A system prompt snippet so the model understands the compressed format |

### Compression passes

- **Minify** — strips all whitespace
- **Prune nulls** — removes null and undefined values from objects
- **Shorten keys** — replaces verbose key names with short aliases (`orderId → oid`, `createdAt → ca`)
- **Columnar arrays** — converts arrays of objects into parallel arrays (keys stated once instead of N times)

---

## Deploy to Vercel (free, ~3 minutes)

```bash
# 1. Clone / download this project
# 2. Push to a public GitHub repo
# 3. Go to vercel.com → New Project → import the repo
# Vercel auto-detects Vite and runs the build. No config needed.
```

That's it. You get a live URL.

---

## Run locally

```bash
npm install
npm run dev
```

---

## Before deploying

Edit `src/App.jsx` footer — replace:
- `Shreshth` → your full name
- `your@email.com` → your real email

---

## Stack

- React 18 + Vite
- Zero runtime dependencies
- 100% client-side — no backend, no API keys, no tracking
