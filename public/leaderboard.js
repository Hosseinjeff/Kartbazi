// Leaderboard page — top 20 players by total wins, from the public
// GET /api/leaderboard endpoint (no auth). Only the «کل» tab has data;
// روزانه / هفتگی / VIP honestly show «به‌زودی». If the endpoint is not
// live yet (server still 0.6.0), the page says so instead of faking rows.

import { $ } from './table-ui.js';

function fa(n) {
  return Number(n || 0).toLocaleString('fa-IR');
}

const listEl = $('lbList');
const myRankNameEl = $('myRankName');
const myRankTextEl = $('myRankText');

const myName = (localStorage.getItem('pasur-name') || 'بازیکن').trim() || 'بازیکن';
myRankNameEl.textContent = myName;

let leaders = null; // null = not loaded / endpoint unavailable
let activeTab = 'all';

function rankMedal(rank) {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return fa(rank);
}

function render() {
  if (activeTab !== 'all') {
    listEl.innerHTML = '<p class="shop-empty">به‌زودی — رده‌بندی این بازه هنوز راه‌اندازی نشده است؛ فعلاً فقط «کل» در دسترس است.</p>';
    myRankTextEl.textContent = '—';
    return;
  }
  if (leaders === null) {
    listEl.innerHTML = '<p class="shop-empty">رده‌بندی هنوز روی سرور فعال نشده است؛ به‌زودی می‌آید.</p>';
    myRankTextEl.textContent = '—';
    return;
  }
  listEl.innerHTML = '';
  if (leaders.length === 0) {
    listEl.innerHTML = '<p class="shop-empty">هنوز کسی در رده‌بندی نیست — اولین برد را تو بگیر!</p>';
    myRankTextEl.textContent = 'هنوز رتبه‌ای نداری';
    return;
  }
  let myRank = -1;
  leaders.forEach((p, i) => {
    const rank = i + 1;
    const row = document.createElement('div');
    const isMe = p.name === myName;
    if (isMe) myRank = rank;
    row.className = 'lb-row' + (rank <= 3 ? ' top3' : '') + (isMe ? ' me' : '');
    const rankEl = document.createElement('span');
    rankEl.className = 'lb-rank';
    rankEl.textContent = rankMedal(rank);
    const playerEl = document.createElement('div');
    playerEl.className = 'lb-player';
    const avatar = document.createElement('span');
    avatar.className = 'avatar-circle small';
    avatar.textContent = (p.name.trim()[0] || 'ب').toUpperCase();
    const nameEl = document.createElement('span');
    nameEl.className = 'lb-name';
    nameEl.textContent = p.name;
    const levelEl = document.createElement('span');
    levelEl.className = 'lb-level';
    levelEl.textContent = `★ ${fa(p.level ?? 1)}`;
    playerEl.append(avatar, nameEl, levelEl);
    const scoreEl = document.createElement('span');
    scoreEl.className = 'lb-score';
    scoreEl.innerHTML = `<span class="trophy">🏆</span> ${fa(p.wins)}`;
    scoreEl.title = `${fa(p.gamesPlayed ?? 0)} بازی`;
    row.append(rankEl, playerEl, scoreEl);
    listEl.appendChild(row);
  });
  if (myRank > 0) {
    myRankTextEl.textContent = `رتبهٔ ${fa(myRank)} — ${fa(leaders[myRank - 1].wins)} برد`;
  } else {
    myRankTextEl.textContent = 'هنوز در ۲۰ نفر اول نیستی — بازی کن و بالا بیا!';
  }
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.remove('active');
      b.removeAttribute('aria-selected');
    });
    btn.classList.add('active');
    btn.setAttribute('aria-selected', 'true');
    activeTab = btn.dataset.tab;
    render();
  });
});

async function load() {
  try {
    const res = await fetch('/api/leaderboard');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    leaders = Array.isArray(data) ? data : (Array.isArray(data.players) ? data.players : []);
  } catch {
    leaders = null;
  }
  render();
}

render();
load();
