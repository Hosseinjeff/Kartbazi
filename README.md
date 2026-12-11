# کارت‌بازی · Kartbazi

Play four-seat Persian **Hokm (حکم)** and **Shelem (شلم)** with bots or friends. The interface is Persian and right-to-left. Games use fixed teams of opposite seats.

## Run

Requires Node.js 22 or later. The game has no npm runtime dependencies.

```sh
npm start
```

Open [localhost:8080](http://localhost:8080). Choose a practice game on the home page, or create a table in the lobby and share its five-letter code. The host starts the table. Bots fill vacant seats. The game shows your team's score from your seat's perspective.

Open **ظاهر میز و ورق** from the home page or table settings. Choose a green dealing table, a walnut tea table, a Tabriz rug, or an Isfahan rug. Card faces and backs are independent. The classic, Persian miniature and high-contrast faces use the same ranks and suits. These choices are saved in the current browser and provide no competitive advantage. Leaving the back on **پیش‌فرض** keeps your equipped shop design.

Select a legal card, then activate it again to play. The same interaction works with Enter or Space. On narrow screens, large hands use two rows so every card remains a separate tap target. In practice, difficulty takes effect the next time you start a match. Music and game sounds have separate switches.

## Rules and balance

| Game | Hand or round | Match |
| --- | --- | --- |
| Hokm | The ruler chooses trump after seeing five cards. Seven tricks win the round. A normal win is 1 point, a 7–0 shutout is 2, and shutting out the ruler's team is 3. | First to at least 7 points |
| Shelem | Bid 100–165 in steps of five. The top bidder takes the ground, discards four cards and sets trump with the opening lead. Each completed hand distributes 165 points. | First above or at 115 points with the higher score. A tie continues. |

Follow the led suit when possible. A player void in that suit may play any card. The game guide on the home page explains bidding and scoring in Persian. The existing regional rules do not include two-player Hokm, jokers, or a Pasur mode.

The three bot levels apply in practice and online. Hard Hokm evaluates candidate cards against eight possible deals sampled from the player's own hand and cards already seen. It never uses the actual opponents' cards. Shelem bots account for the value of the ground, reserve stronger trump leads, and protect points on losing tricks.

## Multiplayer and accounts

- The server validates turns, bids, discards and trump server-side and sends each seat only its own cards. A disconnected player has ten minutes to reclaim a seat while a bot takes their turns. A refreshed tab replaces the old connection.
- Free tables count toward account results and experience. An entry fee is refunded when a player leaves before play, and stays in the pot after play starts. Paid matches require a new table for the next match so players choose to pay again. Coins and diamonds are virtual and cosmetics do not affect the rules.
- Table chat, reports, gifts, and push-to-talk are available in voice rooms. Silent rooms allow gifts but disable chat and voice. Remote microphone connections may require a TURN service. The included LiveKit setting is a configuration placeholder.
- Guest profiles are tied to the current browser. There is no password login or cross-device recovery. The rewarded-ad slot is simulated.

## Architecture and deployment

| Area | Entry points |
| --- | --- |
| Rules and bots | `src/shelem.js`, `src/hokm.js`, `src/bot.js`, `src/hokmBot.js`, `src/hokmSearch.js` |
| Multiplayer | `server.js` → `src/ws.js` → `src/net.js` → `src/lobby.js` and `src/room.js` |
| Accounts and persistence | `src/accounts.js`, `data/players.json` |
| Web | `public/` serves the Persian pages and local WebP table textures |
| Android | `android/` contains the online WebView shell. The offline practice build uses `pasur-preview-single.html`. |

Run one server process per data directory. Rooms and reconnect reservations live in memory. Guest balances and results are written to the on-disk account store. A server restart ends active rooms. Shared storage and lobby routing would be needed before running multiple game replicas.

The Docker and environment configuration are described in [DEPLOY.md](DEPLOY.md). Use HTTPS for a public installation. Check `/healthz` for liveness and `/readyz` for account-store readiness.

The online Android APK accepts the server URL inside the app or as the `site_url` input in the **Android APK** workflow. A build with an empty URL opens the setup screen. The **Build Android APK** workflow instead packages offline practice. Both workflows produce debug APKs.

## Verification

```sh
npm test
node test/ui-smoke.js both
node tools/build-preview.js
node tools/smoke-preview.js
```

The suite covers both engines, voice signaling, WebSocket transport, reconnect ownership, turn deadlines, seat expiry, virtual coins, storage recovery, and both browser drivers. Open the regenerated `pasur-preview-single.html` directly for self-contained practice, including the table and card choices.
