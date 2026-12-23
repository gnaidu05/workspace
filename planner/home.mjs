// The start screen: one calm page with a clock, one focus, shortcuts and a new landscape each day.
import * as L from './logic.mjs';
import { inExtension } from './bridge.mjs';
import { SOUNDS, readSound } from './sounds.mjs';
import { MANTRAS, QUOTES, pickFor } from './words.mjs';

const SKIES = ['#ffd262', '#ffb7d3', '#b3c8ff', '#a8e4cb', '#ffc6a6'];
const SCENES = [
  // hills
  '<ellipse cx="1180" cy="930" rx="640" ry="330" fill="var(--purple)"/><ellipse cx="240" cy="950" rx="620" ry="310" fill="var(--blue)"/><ellipse cx="780" cy="1010" rx="700" ry="270" fill="var(--green)"/>',
  // mountains
  '<path d="M-60 920 260 480 580 920z" fill="var(--blue)"/><path d="M260 480 185 583l45 26 32-26 36 28 38-26z" fill="var(--white)"/><path d="M880 920 1210 420l330 500z" fill="var(--purple)"/><path d="m1210 420-79 120 44 28 34-30 38 32 43-30z" fill="var(--white)"/><path d="M420 920 740 660l320 260z" fill="var(--pink)"/>',
  // sea
  `${[0, 1, 2].map((r) => `<g fill="var(--${['purple', 'blue', 'green'][r]})">${Array.from({ length: 10 }, (_, i) => `<circle cx="${i * 180 - 60 + (r % 2) * 90}" cy="${770 + r * 70}" r="100"/>`).join('')}</g>${r === 0 ? '<path d="M1125 480h10v190h-10z" fill="var(--white)"/><path d="M1142 490l110 160h-110z" fill="var(--white)"/><path d="M1118 520v130h-80z" fill="var(--pink)"/><path d="M1010 675h260l-50 75h-160z" fill="var(--orange)"/>' : ''}`).join('')}`,
  // arches
  [[190, 'purple', 'yellow', 'orange'], [1250, 'orange', 'blue', 'pink'], [720, 'green', 'white', 'purple']].map(([x, ...c], k) => [k === 2 ? 210 : 300, k === 2 ? 140 : 205, k === 2 ? 70 : 110].map((r, i) => `<path d="M${x - r} 920V${900 - (k === 2 ? 0 : 90)}a${r} ${r} 0 0 1 ${2 * r} 0V920z" fill="var(--${c[i]})"/>`).join('')).join(''),
  // town
  [[-20, 520, 170, 'purple'], [150, 640, 150, 'pink'], [300, 730, 210, 'white'], [510, 780, 180, 'green'], [690, 750, 200, 'orange'], [890, 700, 160, 'blue'], [1050, 560, 170, 'yellow'], [1220, 650, 130, 'green'], [1350, 490, 180, 'pink']].map(([x, y, w, c]) => `<path d="M${x} ${y}h${w}V920h-${w}z" fill="var(--${c})"/>${Array.from({ length: Math.floor((890 - y) / 62) }, (_, r) => [0.26, 0.62].map((f) => `<rect x="${x + w * f - 4}" y="${y + 28 + r * 62}" width="26" height="30" rx="4" fill="var(--paper)" stroke-width="4"/>`).join('')).join('')}`).join(''),
  // desert
  '<path d="M-40 780q360-170 760 0t780-40v180H-40z" fill="var(--orange)"/><g fill="var(--green)"><path d="M1130 800V560a38 38 0 0 1 76 0v90h34v-50a27 27 0 0 1 54 0v76a30 30 0 0 1-30 30h-58v100z"/><path d="M190 800V640a30 30 0 0 0-60 0v0a27 27 0 0 0-54 0v50a30 30 0 0 0 30 30h30v90z" transform="translate(20 -10)"/></g><path d="M-40 860q420-90 820-10t720-20v100H-40z" fill="var(--yellow)"/>',
  // garden
  `<ellipse cx="720" cy="1000" rx="1000" ry="170" fill="var(--green)"/>${[[120, 590, 'pink', 'yellow', 1.15], [320, 710, 'blue', 'white', 0.8], [215, 815, 'orange', 'yellow', 0.5], [1222, 815, 'purple', 'yellow', 0.5], [1120, 700, 'yellow', 'orange', 0.85], [1320, 580, 'blue', 'pink', 1.15]].map(([x, y, a, b, s]) => `<path d="M${x} ${y}V900" fill="none" stroke-width="16"/><path d="M${x} ${y}V900" fill="none" stroke="var(--green)" stroke-width="6"/><g transform="translate(${x} ${y}) scale(${s})" fill="var(--${a})">${[0, 60, 120, 180, 240, 300].map((r) => `<circle cx="0" cy="-58" r="38" transform="rotate(${r})"/>`).join('')}<circle r="36" fill="var(--${b})"/></g>`).join('')}`,
];
const NIGHTS = ['#2b2563', '#3d2459', '#1f3068', '#17404f', '#46274f'];
const STARS = [[90, 210, 5], [210, 330, 4], [310, 150, 6], [420, 260, 3], [60, 420, 3], [380, 420, 4], [560, 130, 4], [900, 120, 3], [1010, 300, 5], [1090, 180, 4], [1370, 330, 5], [1300, 430, 3], [1060, 440, 4], [1400, 180, 3]];
const landscape = (ds, dark, me = {}) => {
  const n = Math.abs(L.daysBetween('2026-01-01', ds)), scene = me.scene ? L.SCENES.indexOf(me.scene) : n % SCENES.length, sky = me.sky ?? n % SKIES.length;
  // The sun, moon and stars hang from the top of the window, so no window shape can cut them off.
  const orb = `<svg class="orb" viewBox="0 0 100 100" aria-hidden="true"><g fill="var(--white)" stroke="var(--ink)" stroke-width="3.5" stroke-linejoin="round">${dark ? '<path d="M58 6a44 44 0 1 0 36 58A48 48 0 0 1 58 6z"/>' : '<circle cx="50" cy="50" r="46"/>'}</g></svg>`;
  const stars = dark ? `<svg class="stars" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><g fill="var(--yellow)">${STARS.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g></svg>` : '';
  return [(dark ? NIGHTS : SKIES)[sky], `${stars}${orb}<svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><g stroke="var(--ink)" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${SCENES[scene]}</g></svg>`];
};
const COLORS = ['yellow', 'pink', 'blue', 'green', 'orange', 'purple'];

// Turns "news.example.com" into a safe link, or returns '' if it is not a web address.
export function webAddress(text) {
  const t = text.trim(), full = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try { const u = new URL(full); return !/\s/.test(t) && (u.hostname.includes('.') || u.hostname === 'localhost') && u.href.length <= 500 ? u.href : ''; } catch { return ''; }
}

export function createHome({ $, esc, clock, link, getState, getFocus, commit, begin, toast }) {
  const box = $('#home'), was = {};
  let planning = false; // in the evening the question is about tomorrow
  // Redraws a part only when it differs, so typing and keyboard focus are never lost.
  const put = (id, html) => { if (was[id] !== html) { was[id] = html; $('#' + id).innerHTML = html; } };
  box.innerHTML = `<div id="hArt"></div><header><a class="brand" href=""><img src="icon.svg?3" alt="" width="36" height="36"><span>Planmint</span></a><nav id="hLinks" aria-label="Shortcuts"></nav><button class="btn small dark" data-act="planner" id="hOpen"></button></header>
    <div class="mid"><div id="hFace" role="timer"></div><div id="hHello"></div><div id="hFocus"></div><div id="hNext"></div>${inExtension ? '<form id="hSearch" role="search"><label class="sr" for="hs">Search the web</label><input id="hs" type="search" placeholder="Search the web" autocomplete="off"></form>' : ''}</div><figure id="hQuote" class="quote" aria-label="Quote of the day"></figure><div id="hTools"></div>`;
  if (inExtension) $('#hSearch').onsubmit = (e) => { e.preventDefault(); const text = $('#hs').value.trim(); if (text) chrome.search.query({ text, disposition: 'CURRENT_TAB' }); };
  box.addEventListener('submit', (e) => {
    if (e.target.id !== 'hAsk') return;
    e.preventDefault(); const title = $('#hq').value.trim(); if (!title) return;
    const i = L.cleanItem({ kind: 'task', title, date: L.addDays(L.ymd(new Date()), planning ? 1 : 0), important: true, main: planning, tz: L.deviceZone() });
    getState().items.push(i); if (planning) commit(); else begin(i.id);
  });

  const real = () => getState().items.filter((i) => !i.sample);
  function render(now) {
    const s = getState(), t = L.ymd(now), zone = L.deviceZone(), focus = getFocus(), tasks = real().map((i) => L.localize(i, zone)).filter((i) => i.kind === 'task');
    const hour = now.getHours(), dark = hour < 6 || hour >= 19, [sky, art] = landscape(t, dark, s.me); box.classList.toggle('night', dark); box.style.setProperty('--sky', sky); put('hArt', art);
    put('hHello', `<h1>${L.greeting(now.getHours())}${s.me.name ? `, <button data-act="name">${esc(s.me.name)}</button>` : ''}</h1><p>${s.me.name ? `<span class="sr">Today's mantra: </span>${pickFor(MANTRAS, t)}` : '<button data-act="name">Add your name</button>'}</p>`);
    planning = hour >= 18;
    const picked = (ds) => tasks.filter((i) => i.main && i.status === 'pending' && i.date === ds).at(-1);
    const main = tasks.find((i) => i.id === focus?.id) || tasks.find((i) => i.status === 'ongoing') || picked(t), next = planning && picked(L.addDays(t, 1)), due = tasks.filter((i) => i.status === 'pending' && i.date && i.date <= t).sort((a, b) => b.important - a.important || a.date.localeCompare(b.date));
    const last = tasks.filter((i) => i.status === 'done' && i.doneOn === t).at(-1);
    put('hFocus', main ? `<p class="eyebrow">Main focus</p><div class="main"><button class="tick" data-act="done" data-id="${main.id}" aria-label="Done: ${esc(main.title)}" title="Done"></button><button class="title" data-act="edit" data-id="${main.id}" data-ds="${main.date}">${esc(main.title)}</button></div>
        <div class="acts">${focus?.id === main.id ? `<button class="btn small" data-act="focusPause">${focus.end ? 'Pause' : 'Resume'}</button><button class="btn small" data-act="focusStop">Stop</button>` : `<button class="btn small dark" data-act="focus" data-id="${main.id}">Focus 25 min</button>`}</div>`
      : `${last ? `<p class="last"><span title="${esc(last.title)}">You finished “${esc(last.title)}”</span><button data-act="edit" data-id="${last.id}" data-ds="${last.date || t}" aria-label="Edit ${esc(last.title)}">Edit</button></p>` : ''}${next ? `<p class="eyebrow">Main focus for tomorrow</p><div class="main"><button class="title" data-act="edit" data-id="${next.id}" data-ds="${next.date}" title="Edit">${esc(next.title)}</button></div>`
        : `<form id="hAsk" autocomplete="off"><label for="hq">${planning ? 'What is your main focus for tomorrow?' : last ? 'What is next?' : 'What is your main focus today?'}</label><input id="hq" maxlength="200" placeholder="Finish the proposal" enterkeyhint="done"></form>`}${due.length ? `<div class="acts"><span class="or">${planning ? 'Still open today:' : 'Or pick one:'}</span>${due.slice(0, 3).map((i) => `<button class="btn small" data-act="start" data-id="${i.id}" title="Make this your focus now"><span>${esc(i.title)}</span></button>`).join('')}</div>` : ''}`);
    const n = L.nextMeeting(real(), now), left = n && Math.ceil((L.toDate(n.ds, n.item.time) - now) / 6e4);
    put('hNext', n && left <= 720 ? `<span><b>${esc(n.item.title)}</b> ${left < 60 ? `in ${left} min` : `at ${clock(n.item.time)}`}</span>${link(n.item.place) ? `<a class="btn small dark" href="${esc(link(n.item.place))}" target="_blank" rel="noopener">Join</a>` : ''}` : '');
    const count = tasks.filter((i) => i.status !== 'done' && i.date && i.date <= t).length;
    put('hOpen', count ? `${count} to do today` : 'Open planner');
    put('hLinks', s.links.map((l, k) => `<a href="${esc(l.url)}" title="${esc(l.title)}"><i style="background:var(--${COLORS[k % 6]})">${esc([...l.title][0].toUpperCase())}</i><span>${esc(l.title)}</span></a>`).join('') + `<button data-act="links">${s.links.length ? 'Edit' : 'Add shortcuts'}</button>`);
    const [text, who, from] = pickFor(QUOTES, t);
    put('hQuote', `<blockquote>${esc(text)}</blockquote><figcaption><b>${esc(who)}</b>${from ? `, ${esc(from)}` : ''}</figcaption>`);
    const { kind } = readSound();
    put('hTools', `<button class="btn small" data-act="backdrop">Background</button><button class="btn small" data-act="sounds">${kind ? `Sound: ${SOUNDS[kind]}` : 'Focus sounds'}</button>`);
    tick(now);
  }
  function tick(now) {
    const f = getFocus(), s = f && Math.max(0, Math.ceil((f.end ? f.end - now : f.left) / 1000));
    put('hFace', f ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : clock(L.fromMin(now.getHours() * 60 + now.getMinutes())).replace(/([ap]m)$/, '<small>$1</small>'));
  }

  function editLinks() {
    const d = $('#shortcuts'), s = getState();
    d.innerHTML = `<form method="dialog"><button class="x shut" type="button" data-act="shut" aria-label="Close">&times;</button><h2>Shortcuts</h2>
      <ul>${s.links.map((l) => `<li><span><b>${esc(l.title)}</b><small>${esc(l.url)}</small></span><button type="button" class="btn small" data-drop-link="${l.id}" aria-label="Remove ${esc(l.title)}">Remove</button></li>`).join('')}</ul>
      ${s.links.length < 10 ? '<label class="fld">Web address<input id="lu" maxlength="500" placeholder="news.example.com" autofocus></label><label class="fld">Name<input id="lt" maxlength="24" placeholder="Optional"></label><p id="le" class="error" role="alert"></p><div class="acts"><button class="btn dark">Add</button></div>' : '<p class="muted">That is the most that fit. Remove one to add another.</p>'}</form>`;
    d.querySelector('form').onsubmit = (e) => {
      e.preventDefault(); const url = webAddress($('#lu')?.value || '');
      if (!url) { if ($('#le')) $('#le').textContent = 'Type a web address, like news.example.com'; return; }
      const host = new URL(url).hostname.replace(/^www\./, '');
      const title = $('#lt').value.trim() || host.split('.').slice(0, -1).join('.') || host;
      getState().links.push({ id: L.newId(), url, title: title.slice(0, 24) }); commit(); editLinks();
    };
    d.onclick = (e) => { const id = e.target.dataset?.dropLink; if (id) { const st = getState(); st.links = st.links.filter((l) => l.id !== id); commit(); editLinks(); } };
    if (!d.open) d.showModal(); else $('#lu')?.focus();
  }
  const NAMES = { hills: 'Hills', mountains: 'Mountains', sea: 'Sea', arches: 'Arches', town: 'Town', desert: 'Desert', garden: 'Garden' };
  function pickBackdrop() {
    const d = $('#backdrop'), { me } = getState(), dark = box.classList.contains('night'), skies = dark ? NIGHTS : SKIES, bg = skies[me.sky ?? 0];
    d.innerHTML = `<form method="dialog"><button class="x shut" type="button" data-act="shut" aria-label="Close">&times;</button><h2>Background</h2>
      <h3 id="bs">Landscape</h3><div class="scenes" role="group" aria-labelledby="bs"><button type="button" data-scene="" aria-pressed="${!me.scene}"><span class="surprise">?</span>New each day</button>${L.SCENES.map((k, n) => `<button type="button" data-scene="${k}" aria-pressed="${me.scene === k}"><svg viewBox="0 300 1440 600" preserveAspectRatio="xMidYMax slice" style="background:${bg}" aria-hidden="true"><g stroke="var(--ink)" stroke-width="12" stroke-linejoin="round">${SCENES[n]}</g></svg>${NAMES[k]}</button>`).join('')}</div>
      <h3 id="bc">Colour</h3><div class="skies" role="group" aria-labelledby="bc"><button type="button" class="btn small" data-sky="" aria-pressed="${me.sky === undefined}">New each day</button>${skies.map((c, n) => `<button type="button" data-sky="${n}" aria-pressed="${me.sky === n}" aria-label="${['Yellow', 'Pink', 'Blue', 'Green', 'Peach'][n]}" style="background:${c}"></button>`).join('')}</div>
      <p class="muted">Each colour has a dark version for the evening.</p></form>`;
    d.onclick = (e) => {
      const b = e.target.closest('[data-scene],[data-sky]'); if (!b) return;
      const st = getState(), next = { ...st.me }, key = 'scene' in b.dataset ? 'scene' : 'sky', v = b.dataset[key];
      if (v === '') delete next[key]; else next[key] = key === 'sky' ? +v : v;
      st.me = next; commit(); pickBackdrop(); d.querySelector(`[data-${key}="${v}"]`).focus();
    };
    if (!d.open) d.showModal();
  }
  return { render, tick, editLinks, pickBackdrop };
}
