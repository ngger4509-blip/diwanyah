# لَمة (Lamma) — Iraqi party games in the browser

One host creates a room, 2–32 friends join by 4-letter code or QR. No sign-up, no install, no paywall, no ads.

## Why Socket.IO on Render
The server owns every timer, secret role and score, and keeps rooms only in memory. A single long-running
Node process is the simplest way to do that. PartyKit and Supabase are **not** needed.

## Folder structure

```
lamma/
├─ render.yaml              # Render blueprint (game server)
├─ shared/src/index.ts      # Types: Room, Player, GameState, PromptPack, socket events
├─ server/
│  ├─ src/index.ts          # HTTP + Socket.IO, CORS, rate limits
│  ├─ src/rooms.ts          # rooms, reconnect tokens, host controls, timers, 2h TTL
│  ├─ src/games/            # base + barra, trap, lie, mafia, wave, draw
│  ├─ packs/*.json          # prompts (server-side, so players can't peek)
│  └─ test/bots.ts          # bots play every game end to end
└─ web/
   ├─ app/page.tsx          # create / join
   ├─ app/room/[code]/      # phone controller + lobby
   ├─ app/screen/[code]/    # TV / projector mode
   ├─ components/           # Lobby, HostDrawer, GameStage, Board (canvas), Dial, QR
   └─ lib/                  # socket, reconnection, sounds, brand name
```

## Run locally
Needs Node 20.9 or newer.

```bash
npm install
npm run dev          # web on :3000, server on :4000
npm test             # bot playthrough of all games
```

Open http://localhost:3000. To test with phones on the same Wi-Fi, open `http://<your-computer-ip>:3000`
on the computer too (so the QR code points at an address phones can reach). If Next.js warns about a
blocked dev origin, add your IP to `allowedDevOrigins` in `web/next.config.ts`, or use
`npm run build && npm start -w server` plus `npm start -w web`.

## Deploy for free

### 1. Put the code on GitHub
Create an empty repository on github.com, then in the `lamma` folder:

```bash
git init && git add . && git commit -m "Lamma"
git branch -M main
git remote add origin https://github.com/YOUR_NAME/lamma.git
git push -u origin main
```

### 2. Game server on Render
1. render.com → sign in with GitHub → **New → Blueprint** → pick the repo. `render.yaml` fills in everything.
2. When asked for `CORS_ORIGINS`, type `https://example.vercel.app` for now (fixed in step 4).
3. Deploy, then copy the service URL, e.g. `https://lamma-server.onrender.com`.
4. Open `<that URL>/health` — you should see `{"ok":true,"rooms":0}`.

Manual setup instead of Blueprint: **New → Web Service**, Root Directory *empty*, Instance **Free**,
Build `npm ci --include=dev -w server -w shared && npm run build -w server`,
Start `node server/dist/index.js`.

### 3. Frontend on Vercel
1. vercel.com → **Add New → Project** → import the same repo.
2. **Root Directory: `web`** (Framework: Next.js; leave build settings as they are).
3. Add the environment variables below, then **Deploy**.

| Where | Name | Value |
|---|---|---|
| Vercel | `NEXT_PUBLIC_SERVER_URL` | `https://lamma-server.onrender.com` (your Render URL, no trailing slash) |
| Vercel (optional) | `NEXT_PUBLIC_BRAND_NAME` | `لَمة` or your own name |
| Render | `CORS_ORIGINS` | `https://your-app.vercel.app` (your Vercel URL) |
| Render | `NODE_VERSION` | `22` (already in `render.yaml`) |

Do not set `PORT`; Render provides it. No API keys or database are needed.

### 4. Connect the two
Render → your service → **Environment** → set `CORS_ORIGINS` to the exact Vercel production URL → save
(it redeploys). Several domains are comma-separated. Vercel *preview* URLs are different origins and will
be refused unless you list them.

`NEXT_PUBLIC_*` values are baked in at build time: after changing one, **redeploy** the frontend (Vercel or Netlify).

## Free-tier limits to know
- Render's free service sleeps after 15 idle minutes; the next visit takes about a minute to wake it.
  Open the site a minute before your friends arrive. An active room keeps it awake.
- Rooms live in memory: a server restart or redeploy ends current games.
- Run **one** server instance only.
- Vercel's Hobby plan is for non-commercial use.

## Editing prompts
Edit the JSON files in `server/packs/`, commit and push. Counts: برّه السالفة 90 words, سؤال ملغوم 43 pairs,
جذبة بيضة 43 facts, المافيا 40 narrator lines, على نفس الموجة 42 cards, ارسمها 60 words + 40 sentences.
The جذبة بيضة facts were written from general knowledge, not individually fact-checked; some are popular
anecdotes, so skim them once.

## Privacy
No accounts, cookies or analytics. The browser's `localStorage` holds a random rejoin token, your name,
avatar and sound setting. The server keeps rooms in RAM and wipes them after 2 hours of inactivity.
