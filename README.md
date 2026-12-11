# پاسور، شلم، حکم آنلاین — Shelem + Hokm (Milestone 6)

«پاسور، شلم، حکم آنلاین» — یک بازی ورق فارسی برای شلم، حکم و پاسور.
در نسخهٔ ۶ شلم و حکم هم در برابر ۳ بات و هم **آنلاین با بازیکنان
واقعی** (سرور WebSocket روی همین دستگاه) قابل بازی‌اند، با **حساب
مهمان، کیف پول سکه، سکهٔ روزانه، میزهای با ورودی، فروشگاه ظاهری**،
**چت میز، ویس‌چت، هدیهٔ رایگان و مدیریت (گزارش/بلاک/بی‌صدای میزبان)**
و آمادهٔ استقرار (پیکربندی محیطی، داکر، سلامت سرور) — هنوز جایی
مستقر نشده است.
فارسی، راست‌به‌چپ، بدون وابستگی خارجی، بدون مرحلهٔ ساخت.

## Deployment-ready (Milestone 6)

- **پیکربندی:** همهٔ هاست/پورت/آدرس در `src/config.js` از متغیرهای محیطی
  خوانده می‌شود (`.env.example` را ببینید). پیش‌فرض‌های محلی بدون تغییر
  مانده‌اند — `npm start` مثل قبل روی `http://localhost:8080` کار می‌کند.
- **داکر:** `Dockerfile` (Node 22 slim، کاربر غیرروت `node`) و
  `docker-compose.yml` فقط سرور بازی را بالا می‌آورند؛ دادهٔ بازیکن‌ها در
  والیوم `pasur-data` می‌ماند. روی این دستگاه داکر نیست، پس فایل‌ها با
  بازبینی + تست تأیید شده‌اند؛ روی سرور `docker compose config -q` را اجرا کنید.
- **سلامت:** `GET /healthz` (وضعیت، آپتایم، میزها، بازیکن‌ها) و
  `GET /readyz` (به‌علاوهٔ قابل‌نوشتن بودن فروشگاه داده) برای واچر
  مانیتورینگ. `GET /api/config` پیکربندی عمومی و بدون رمز را به مرورگر می‌دهد.
- **ایمنی داده:** نوشتن `players.json` اتمی است (فایل موقت + تغییر نام) و
  در هر استارت یک بکاپ `players.json.bak` گرفته می‌شود؛ اگر فایل اصلی خراب
  باشد، از بکاپ بازیابی می‌شود (تست‌شده با `kill -9` وسط نوشتن).
- **ویس:** سرور TURN از پیکربندی می‌آید (TURN روی TLS پورت ۴۴۳)؛ بدون آن،
  مش روی شبکهٔ محلی کار می‌کند. جای LiveKit (SFU) در `public/voice.js`
  مشخص شده و با خالی بودن `LIVEKIT_URL` مش استفاده می‌شود.
- راهنمای کامل استقرار: `DEPLOY.md` (فارسی).

## Run locally

```bash
npm start
# then open http://localhost:8080
```

Or without npm: `node server.js` (Node >= 22, built-ins only — the tests
use Node's built-in `WebSocket` client, which 22 has and 20 does not).
The home page is a game picker (شلم / حکم); Pasur is listed as coming soon.
The lobby is at `/lobby.html`: create a table, join an open table, or
join a private table with its 5-letter code. Two browser windows on
the same machine can play each other; empty seats fill with bots.
The profile + shop page is at `/profile.html`.

## Accounts, wallet and coins (Milestone 4)

- **حساب مهمان:** هر مرورگر یک شناسهٔ بازیکن ماندگار دارد (در
  localStorage)؛ بدون رمز عبور. نام از لابی یا پروفایل قابل تغییر است.
  آمار (بازی، برد، باخت، سطح، تجربه، دستاوردها) روی سرور در
  `data/players.json` ذخیره می‌شود.
- **سکهٔ شروع:** هر حساب جدید ۱٬۰۰۰ سکه دارد.
- **سکهٔ روزانه:** از لابی یا پروفایل، روزی یک بار؛ چرخهٔ ۷ روزه:
  ۲۰۰، ۳۰۰، ۴۰۰، ۵۰۰، ۷۰۰، ۸۰۰، ۱٬۵۰۰. رشته قطع شود از روز ۱ شروع
  می‌شود.
- **میزهای با ورودی:** هنگام ساختن میز ورودی را انتخاب کنید: رایگان،
  ۵۰، ۱۰۰، ۲۵۰، ۵۰۰ یا ۱٬۰۰۰ سکه. ورودی هنگام پیوستن کم می‌شود؛
  ترک میز پیش از شروع پس می‌دهد. از کل ورودی میز، ۱۰٪ حق میز کم
  می‌شود و بقیه بین بازیکنان انسانی تیم برنده تقسیم می‌شود؛ اگر تقسیم
  مساوی نشد، باقیمانده به اولین برنده می‌رسد. سکهٔ کم باشد، میز
  با پیام فارسی رد می‌کند و راه گرفتن سکه را می‌گوید.
- **میز سکوت / ویس‌چت:** هر میز یکی از این دو حالت را دارد؛ در میز
  سکوت چت و ویس سرور رد می‌شود، ولی هدیه آزاد است.
- **الماس:** هر حساب جدید ۰ الماس دارد؛ روز ۷ چرخهٔ سکهٔ روزانه
  ۱۰ الماس هم می‌دهد. الماس برای آیتم‌های لاکچری فروشگاه خرج می‌شود.
- **فروشگاه:** فقط ظاهری — پشت کارت و نمد میز و آواتار با سکه یا الماس
  خریده می‌شود؛ خرید خودکار می‌پوشد؛ در پروفایل قابل تعویض است؛
  سر میز آنلاین نشان داده می‌شود. بستهٔ سکه با الماس خریده می‌شود و
  قابل تکرار است؛ تقویت تجربه (×۲ برای ۵ مسابقه یا ×۳ برای ۱۰ مسابقه)
  تجربهٔ مسابقه را چند برابر می‌کند؛ بستهٔ شکلک VIP برای ۷ روز
  ۱٬۰۰۰ سکه است. آیتم‌های لاکچری ۲۵٬۰۰۰ تا ۱۰۰٬۰۰۰ سکه یا ۲۵ تا
  ۱۰۰ الماس قیمت دارند. هیچ آیتمی در برد و باخت اثر ندارد.
- **رده‌بندی:** `GET /api/leaderboard` بیست بازیکن برتر را بر اساس
  تعداد برد نشان می‌دهد.
- **تبلیغ جایزه‌دار:** فعلاً جای خالیِ واضح (نمایشی) است: ۵ ثانیه
  شمارش معکوس، بعد ۱۰۰ سکه، حداکثر ۵ بار در روز. شبکهٔ تبلیغ واقعی
  بعداً با همان پیام `adWatch` وصل می‌شود.
- سکه فقط مجازی است: بدون نقد کردن، بدون انتقال سکه بین بازیکن‌ها،
  بدون هیچ کلمهٔ مربوط به شرط‌بندی/قمار/جایزهٔ نقدی.

## Chat, voice and gifts (Milestone 5)

- **چت میز:** فقط همین میز، فارسی راست‌به‌چپ؛ فیلتر فحش (کلمهٔ بد می‌شود `***`)،
  حداکثر ۲۰۰ حرف، حداکثر یک پیام در ۲ ثانیه. پیام‌های ۲۰ تای آخر برای کسی که
  تازه می‌نشیند هم فرستاده می‌شود؛ تاریخچه فقط همین جلسه است.
- **ویس‌چت:** WebRTC مش (P2P) بین ۴ بازیکن میز؛ سیگنالینگ از همان WebSocket
  بازی رد می‌شود و هرگز از میز بیرون نمی‌رود. دکمهٔ «روشن کردن صدا» میکروفون
  را می‌گیرد؛ صحبت فقط با **نگه داشتن دکمه** (push-to-talk) است؛ بی‌صدا کردن
  خودم و هر بازیکن جدا ممکن است. حلقهٔ سبز دور نام کسی که حرف می‌زند می‌چرخد.
  صدا Opus است؛ **ضبط و ذخیره نمی‌شود**. ماژول `public/voice.js` طوری نوشته
  شده که در زمان دیپلوی با همان رابط می‌شود جایش LiveKit (SFU) گذاشت.
  در لوکال‌هاست بدون STUN/TURN وصل می‌شود؛ در دیپلوی باید به coturn خودمان
  (TURN روی TLS پورت ۴۴۳) اشاره کند، نه STUN گوگل.
- **هدیه:** فقط ظاهری و **رایگان** — گل 🌹، جام 🏆، تشویق 👏، قلب ❤️، تاج 👑؛
  یک هدیه انتخاب کن و روی نام بازیکن بزن؛ روی آواتارش شناور می‌شود. هدیه
  هرگز سکه نیست و به پول تبدیل نمی‌شود.
- **مدیریت (قانون محتوای کاربر مایکت):** گزارش هر بازیکن (در لاگ سرور ثبت
  می‌شود)، بلاک (چت، هدیه و صدای آن بازیکن برای تو پنهان می‌شود)، و میزبان
  می‌تواند یک بازیکن را برای کل میز بی‌صدا کند. همهٔ این‌ها در کنسول سرور
  لاگ می‌شوند.
- **تست واقعی صدا در مرورگر بدون هدست انجام نشده** — سیگنالینگ (offer/
  answer/ICE) با تست خودکار تأیید شده، ولی کیفیت واقعی صدا را فقط با دو
  مرورگر و میکروفون می‌شود شنید.

## Play

- Home page: pick **شلم** or **حکم** first.
- You sit at the bottom; your partner is bot 2 (top). Teams are 0+2 vs 1+3.
- Click a card once to select it, click the same card again to play it.

### Shelem (شلم)

- Bid with **پاس** or a bid in steps of 5 from 100 to 165 (**شلم! ۱۶۵**).
- If you win the bid you take the 4 kitty cards, then discard exactly 4.
- Your first lead sets the trump (حکم).
- First team to **115** match points wins the match.

### Hokm (حکم)

- 5 cards are dealt first; the ruler (حاکم) is the player who received the
  first Ace in deal order. The ruler picks the trump, then everyone is
  dealt to 13 cards. The ruler leads the first trick.
- First team to **7 tricks** wins the round: 1 point normally, **کت** 7-0 =
  2 points, shutting out the ruler's team = 3 points.
- The ruler keeps the seat while their team wins the round; on a loss the
  ruler passes to the next player. First team to **7 points** wins the match.
- Hokm uses a blue felt; Shelem uses a green felt.

### Online (لابی و میز آنلاین)

- Open `/lobby.html`, pick a name, choose the game and press «ساخت
  میز» — or join an open table, or join by the 5-letter code.
- The table page is one page for both games (`table-online.html`);
  the felt colour follows the game (green Shelem, blue Hokm).
- If your connection drops, the page reconnects by itself and you
  return to the same seat; meanwhile a bot plays for you. If you
  press «ترک میز», your seat becomes a bot for good.
- If a player is silent for 30 seconds, a bot plays for them.
- Empty seats are bots from the start, so a table can start with
  just one player.

## Rules implemented

### Shelem (standard Persian Shelem)

- 52-card deck, no jokers in v2. 12 cards each + 4 face-down kitty cards.
- Bidding from 100 in steps of 5 up to 165; pass or bid in turn.
- Bid winner takes the kitty (16 in hand), discards exactly 4; the
  discarded cards' points + one ground trick go to the winner's team.
- Must follow suit if possible; trump beats other suits; highest trump
  (or highest card of the led suit) wins the trick.
- Scoring per hand: Ace = 10, ten = 10, five = 5, each trick = 5 points,
  ground counts as one trick. Total = 100 + 12×5 + 5 = **165**.
- Match: bidder's team scores the bid if they reach it, otherwise loses
  the bid amount; the other team scores what it took.

### Hokm (4-player team mode)

- 52-card deck, 13 cards each; ruler by first Ace; ruler picks trump.
- Must follow suit if possible; trump is not mandatory on void.
- Round ends as soon as a team reaches 7 tricks (remaining cards stay
  unplayed). Kot 7-0 = 2 points, ruler's team kotted = 3 points.
- Ruler rotation: keep on win, pass to the next player on loss.
- Match target: 7 points.

## Files

| File | What it is |
| --- | --- |
| `package.json` | Project metadata; `npm test` / `npm start` |
| `server.js` | Tiny dependency-free static server (Node built-ins only); serves `public/` pages/assets and `src/` engine modules; `GET /api/rooms` public lobby list; WebSocket on `/ws`; owns the accounts store (`data/players.json`) |
| `src/accounts.js` | Guest accounts + wallet: 1,000 starting coins, 7-day daily ladder (day 7 also grants 10 diamonds), rewarded-ad grants (max 5/day), cosmetics shop (backs/felts/avatars/boosts/coin packs/sticker pack, coins or diamonds), XP/levels, achievements, match settlement (pot split minus 10% table rake) — JSON file store |
| `src/ws.js` | Minimal WebSocket server on Node built-ins only (RFC 6455 handshake, frame codec, ping/pong/close, fragmented messages, 1 MB cap) |
| `src/room.js` | One table: server-side dealing, server-validated moves, censored states, reconnect by seat token, bot substitution, 30 s turn timer, entry-fee charge/refund, pot settlement hook |
| `src/lobby.js` | Lobby: create/list/get/get-by-code, public list, prune idle empty rooms after 10 min, entry-fee validation, match settlement + profile push |
| `src/net.js` | WebSocket message protocol (client: `identify`/`create`/`join`/`joinCode`/`rejoin`/`start`/`rematch`/`action`/`leave`/`daily`/`shopBuy`/`shopEquip`/`adWatch`; server: `joined`/`state`/`profile`/`dailyResult`/`shopResult`/`adResult`/`error`/`left`) |
| `public/lobby.html` + `public/lobby.js` | Lobby page: wallet bar (coins, daily reward, rewarded-ad placeholder), name, create table (game + private + entry fee), join by code, open tables with entry fees |
| `public/profile.html` + `public/profile.js` | Profile page: name, coins, level + XP bar, stats, achievements, daily reward, rewarded-ad placeholder, cosmetics shop (buy/equip) |
| `public/table-online.html` + `public/online-app.js` | One online table page for both games (same 3D look, two-tap moves, bid/discard/trump panels, reconnect, equipped card back + felt) |
| `test/ws.test.js` | WebSocket codec + live transport test |
| `test/room.test.js` | Room + lobby tests (full Shelem hand with leak check, turn timer, bot substitution, reconnect, leave) |
| `test/ws-client.js` | Test helper: real WebSocket client + auto-player |
| `test/accounts.test.js` | Accounts unit tests: new account, daily streak, ads, shop, settlement, persistence |
| `test/coins.test.js` | Coins end-to-end over real WebSockets: daily, ads, shop, entry fees, pot payout, broke refusal, leave refund, guests |
| `test/server-play.js` | End-to-end over real WebSockets: lobby API, full Shelem hand + full Hokm round, illegal-move rejection |
| `test/server-reconnect.js` | End-to-end over real WebSockets: drop, bot substitution, token rejoin, wrong token, leave |
| `src/shelem.js` | Shelem rules engine (ES module, Node + browser) |
| `src/bot.js` | Shelem bot heuristics + shared trick-taking play chooser |
| `src/hokm.js` | Hokm rules engine (ES module, Node + browser): first-ace ruler, trump pick, 7-trick rounds, kot scoring, ruler rotation, `HokmGame` state machine |
| `src/hokmBot.js` | Hokm bot: trump choice by suit strength + shared play chooser |
| `public/index.html` | Home page: game picker (شلم / حکم / پاسور به‌زودی) |
| `public/shelem.html` | Shelem table page (green felt) |
| `public/hokm.html` | Hokm table page (blue felt, trump picker) |
| `public/table-ui.js` | Shared table UI helpers: 3D cards, suits, Persian labels |
| `public/app.js` | Shelem game driver + UI (two-tap card play, bidding + discard panels, hand-result screen) |
| `public/hokm-app.js` | Hokm game driver + UI (trump picker, round-result screen with kot) |
| `public/style.css` | Wooden frame, green/blue felt, 3D cards, animations, picker page |
| `test/selfplay.js` | Shelem self-play test: 4 bots, full hands end-to-end |
| `test/hokm-engine.js` | Hokm engine test: unit checks + full matches with random legal moves |
| `test/hokm-selfplay.js` | Hokm self-play test: 4 bots, full matches end-to-end |
| `test/ui-smoke.js` | UI smoke test: imports both drivers in Node with a DOM stub |
| `android/` | Android app: a thin WebView shell around the same `public/` pages, built by `.github/workflows/android.yml` |
| `test/android.test.js` | Android checks: permissions, launcher entry, one site address, APK artifact |

## اندروید (APK)

اپ اندروید همین بازی است، نه یک نسخهٔ دوم: یک WebView نازک که همان
صفحه‌های `public/` را از سایت نشان می‌دهد. پس هر تغییری در بازی، در اپ هم
هست.

- **گرفتن فایل نصبی:** در گیت‌هاب به تب **Actions** → «Android APK» → آخرین
  اجرا برو و از بخش **Artifacts** فایل `pasur-shelem-hokm-apk` را دانلود کن
  (داخلش `pasur-shelem-hokm.apk` است). این فایل امضای debug دارد و برای تست
  روی گوشی نصب می‌شود؛ برای انتشار در مایکت/بازار باید نسخهٔ release با
  کلید خودت ساخته شود.
- **آدرس بازی:** اپ آدرس `BuildConfig.SITE_URL` را باز می‌کند. اگر سرور جابه‌جا
  شد، یا در Actions دکمهٔ **Run workflow** را بزن و `site_url` را پر کن، یا
  همان آدرس را از داخل خود اپ (کادر آدرس وقتی سرور جواب نمی‌دهد) عوض کن.
- **میکروفون میز:** اپ اجازهٔ `RECORD_AUDIO` می‌خواهد و صدای WebView فقط بعد
  از همان اجازه داده می‌شود؛ لینک‌های سایت‌های دیگر در مرورگر گوشی باز
  می‌شوند و بازی در اپ می‌ماند.
- **ساختن دستی روی لپ‌تاپ:** در پوشهٔ `android` دستور
  `gradle assembleDebug` (نسخهٔ Gradle 8.7 و JDK 17).

## Tests

```bash
npm test
# Shelem self-play + Hokm engine + Hokm self-play + WebSocket transport
# + room/lobby tests + accounts tests + coins end-to-end + two end-to-end
# suites over real WebSockets.
# Asserts: no illegal move, hands/rounds add up, kot scoring,
# ruler rotation, matches end at their targets, censored hands never
# leak, disconnect/reconnect and bot substitution work.
node test/ui-smoke.js both
# Imports both UI drivers with a DOM stub and runs the bot turns.
```

## Not in v3 (unfinished / simplified)

- No jokers / joker modes (Shelem); no 2-player Hokm — the stock (استوک)
  mechanics differ by region, so 2-player mode was left out on purpose.
- No accounts, wallet, coins, ads or voice chat — name only, stored in
  the browser; the server is local-only (localhost), nothing deployed.
- No deployment and no GitHub repo.
- A disconnected player's seat is reserved for 10 minutes, then the
  room closes; the invite code is 5 letters with no expiry while the
  room lives.
- Dealer rotates each hand in Shelem; in Hokm the ruler rotates by the
  win/loss rule. If everybody passes in Shelem, the hand is redealt.
- Bots use simple heuristics (no partnership signalling, no card counting).
- No sounds or chat; no Pasur mode yet (the name covers all three,
  only Shelem and Hokm are playable in v3).
