import { $ } from './table-ui.js';

const list = $('lbList');
const number = (value) => Number(value).toLocaleString('fa-IR');

function notice(text) {
  const item = document.createElement('p');
  item.className = 'shop-empty';
  item.textContent = text;
  list.replaceChildren(item);
}

async function loadLeaders() {
  try {
    const response = await fetch('/api/leaderboard', { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error('leaderboard unavailable');
    const leaders = await response.json();
    if (!leaders.length) {
      notice('هنوز بازی ثبت‌شده‌ای در جدول نیست.');
      return;
    }
    const rows = leaders.map((player, index) => {
      const row = document.createElement('div');
      row.className = 'lb-row' + (index < 3 ? ' top3' : '');
      const rank = document.createElement('span');
      rank.className = 'lb-rank';
      rank.textContent = number(index + 1);
      const identity = document.createElement('div');
      identity.className = 'lb-player';
      const avatar = document.createElement('span');
      avatar.className = 'avatar-circle small';
      avatar.textContent = [...player.name.trim()][0] || 'ب';
      avatar.setAttribute('aria-hidden', 'true');
      const name = document.createElement('bdi');
      name.className = 'lb-name';
      name.textContent = player.name;
      const level = document.createElement('span');
      level.className = 'lb-level';
      level.textContent = `سطح ${number(player.level)}`;
      identity.append(avatar, name, level);
      const wins = document.createElement('span');
      wins.className = 'lb-score';
      wins.textContent = number(player.wins);
      row.append(rank, identity, wins);
      return row;
    });
    list.replaceChildren(...rows);
  } catch {
    notice('دریافت رده‌بندی ممکن نشد. چند لحظهٔ دیگر دوباره امتحان کنید.');
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'تلاش دوباره';
    retry.addEventListener('click', () => {
      notice('در حال بارگذاری…');
      loadLeaders();
    });
    list.appendChild(retry);
  }
}

loadLeaders();
