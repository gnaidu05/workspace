// The first-time walkthrough. It lights up one real part of the page at a time and says, in small words, what it does.
const KEY = 'shapeday.tour';
export const seen = () => { try { return !!localStorage.getItem(KEY); } catch { return true; } }; // cannot remember, so do not nag
const remember = () => { try { localStorage.setItem(KEY, '1'); } catch { /* blocked */ } };

// at: what to light up (the first one on the page). on: the screen it lives on. do: what to press, in order.
export const WELCOME = { face: 'star', title: 'Hello! This is Planmint.', say: 'It remembers the things you want to do, so you do not have to. Shall we look around together?' };
export const HOME = [
  { on: 'home', at: ['#hAsk', '#hFocus'], face: 'star', title: 'One big thing', say: 'What is the most important thing to do? It lives here.', do: ['Press the white box.', 'Type one thing, like “Clean my room”.', 'Press Enter on your keyboard.'] },
  { on: 'home', at: ['#hLinks button'], face: 'circle', title: 'Little doors', say: 'A shortcut is a little door to a website you love. One press, and you are there.', do: ['Press “Add shortcuts”.', 'Type the website you want.'] },
  { on: 'home', at: ['#hTools'], face: 'square', title: 'Make it yours', say: 'Pick the picture you like: the sea, the hills, a garden. You can pick a sound too, like rain, to help you concentrate.', do: ['Press “Background” for pictures.', 'Press “Focus sounds” for sounds.'] },
  { on: 'home', at: ['#hOpen'], face: 'star', title: 'All your plans', say: 'This button opens your planner. All your plans live in there. Let us go inside!' },
];
export const PLANNER = [
  { at: ['#heading'], face: 'circle', title: 'This is today', say: 'The big words tell you what day it is. The buttons under them turn the page, like in a book.', do: ['Press “Next” to see tomorrow.', 'Press “Back” to see the day before.'] },
  { at: ['#quick'], face: 'star', title: 'Tell Planmint what to do', say: 'Write a thing here, and Planmint will remember it for you.', do: ['Press the long white box.', 'Type something, like “Feed the cat today”.', 'Press “Add”. Now it is on your list!'] },
  { at: ['#quick'], face: 'square', title: 'Is there a time for it?', say: 'Then type the time too, like “Swimming tomorrow 4pm”. Planmint puts it on the right day, at the right time, all by itself.' },
  { at: ['.cards li:has([data-act=start])', '.main .head'], face: 'circle', title: 'Your list', say: 'Every thing you want to do gets its own card. A circle means it is waiting for you.', do: ['Press “Start” when you begin. The circle turns into a square.', 'Press “Done” when you finish. The square turns into a star!'] },
  { at: ['#art'], face: 'star', title: 'Finish things, win shapes', say: 'Each time you finish something, a new shape drops in up here. Do lots of things, and you fill the page with shapes!' },
  { at: ['.rail', '.main .head'], face: 'square', title: 'What happens when', say: 'These are the things that happen at a time. Today is at the top, and the next days come below. A line through something means it is over.' },
  { at: ['#timer'], face: 'circle', title: 'The yellow clock', say: 'It counts down to your next plan. It can also help you do just one thing, with no wandering off.', do: ['Start something on your list.', 'Press “Focus 25 min” here.', 'Do only that one thing until the clock gets to zero.'] },
  { at: ['.habits'], face: 'star', title: 'Things you do every day', say: 'A habit is something you do again and again, like brushing your teeth.', do: ['Find today. Its letter has a line under it.', 'Press the circle below it when you have done the habit. It fills with colour!'] },
  { at: ['#nav'], face: 'square', title: 'Look near, look far', say: '“Day” shows one day. “Week” shows seven days. “Month” shows the whole month. “Board” puts your things in three piles: waiting, doing and finished.' },
  { at: ['#menuBtn'], face: 'circle', title: 'The box of extras', say: 'More good things hide in here.', do: ['Press “Menu”.', 'Press “Your name”, and Planmint will say hello to you.', 'Look for “reminders”. When they are on, Planmint tells you 10 minutes before a meeting.'] },
  { at: ['#acctBtn'], when: (s) => s.canSignIn, face: 'square', title: 'Same plans everywhere', say: 'Make an account here, and your phone and your computer show the same plans. No account? That is fine. Your plans stay in this browser.' },
  { at: ['.sample'], when: (s) => s.hasSample, face: 'circle', title: 'These plans are pretend', say: 'We put them here so you can play. Press anything you like!', do: ['When you are ready for your own plans, press “Clear them”.'] },
];
export const END = { face: 'star', title: 'You did it!', say: 'Now you know how Planmint works. Want to see this again? Open the planner, press “Menu”, then “Show me around”.' };

const FACES = {
  circle: '<circle cx="50" cy="50" r="38" fill="var(--pink)"/>',
  square: '<rect x="14" y="14" width="72" height="72" rx="12" fill="var(--blue)" transform="rotate(4 50 50)"/>',
  star: '<path d="M50 6l13 28 31 4-23 21 6 31-27-15-27 15 6-31L6 38l31-4z" fill="var(--yellow)"/>',
};
const face = (k) => `<svg class="pal" viewBox="0 0 100 100" aria-hidden="true"><g stroke="var(--ink)" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${FACES[k]}<path d="M41 57q9 9 18 0" fill="none"/></g><g fill="var(--ink)"><circle cx="40" cy="47" r="4.500"/><circle cx="60" cy="47" r="4.500"/></g></svg>`;

export function createTour({ box, go, getView, facts, onClose }) {
  let steps = [], n = 0, from = 'day';
  box.innerHTML = '<div class="spot"></div><div class="tip"></div>';
  const [spot, tip] = box.children;
  const visible = (el) => { const r = el?.getBoundingClientRect(); return r && r.width && r.height; };
  const target = () => (steps[n].at || []).map((q) => document.querySelector(q)).find(visible);

  // Card under the lit part if it fits, else above, else beside it, else at the bottom of the window.
  function place(scroll) {
    if (!box.open) return;
    tip.style.width = '';
    const el = target(), W = innerWidth, H = innerHeight, gap = 16, pad = 8; let w = tip.offsetWidth, h = tip.offsetHeight;
    spot.classList.toggle('none', !el);
    if (!el) { spot.removeAttribute('style'); tip.style.left = `${(W - w) / 2}px`; tip.style.top = `${Math.max(12, (H - h) / 2)}px`; return; }
    let r = el.getBoundingClientRect();
    if (scroll) { scrollBy({ top: r.top - Math.max(24, (H - r.height - h - gap) / 2), behavior: 'instant' }); r = el.getBoundingClientRect(); }
    const L = Math.max(4, r.left - pad), T = Math.max(4, r.top - pad), R = Math.min(W - 4, r.right + pad), B = Math.min(H - 4, r.bottom + pad);
    Object.assign(spot.style, { left: `${L}px`, top: `${T}px`, width: `${Math.max(0, R - L)}px`, height: `${Math.max(0, B - T)}px` });
    let x = Math.min(Math.max(12, L), W - w - 12), y = H - h - 12;
    if (B + gap + h <= H - 8) y = B + gap;
    else if (T - gap - h >= 8) y = T - gap - h;
    else {
      const left = L - gap - 12, right = W - R - gap - 12, room = Math.max(left, right);
      if (room >= 300) { // a little narrower is fine beside it
        tip.style.width = `${Math.min(w, room)}px`; w = tip.offsetWidth; h = tip.offsetHeight;
        x = left >= right ? L - gap - w : R + gap; y = Math.min(Math.max(12, T), H - h - 12);
      }
    }
    tip.style.left = `${x}px`; tip.style.top = `${y}px`;
  }
  function show(k) {
    n = k; const s = steps[n], first = n === 0, last = n === steps.length - 1, count = steps.length - 2;
    if (!first && getView() !== (s.on || (last ? getView() : 'day'))) go(s.on || 'day');
    tip.innerHTML = `<div class="who">${face(s.face)}${first || last ? '' : `<span class="muted">${n} of ${count}</span>`}</div>
      <h2 id="tourTitle" tabindex="-1">${s.title}</h2><p>${s.say}</p>${s.do ? `<ol>${s.do.map((x) => `<li>${x}</li>`).join('')}</ol>` : ''}
      <div class="acts">${last ? '' : `<button class="btn small" data-tour="skip">Skip</button>`}<span></span>${first ? '' : '<button class="btn small" data-tour="back">Back</button>'}<button class="btn small dark" data-tour="next">${first ? 'Show me' : last ? 'Start planning' : 'Next'}</button></div>`;
    place(true); tip.querySelector('h2').focus({ preventScroll: true }); // so a screen reader reads each new card
  }
  function next() {
    // Some steps depend on what the page has, which is only known once it has settled.
    if (n === 0) { const f = facts(); steps = [WELCOME, ...(from === 'home' ? HOME : []), ...PLANNER.filter((s) => !s.when || s.when(f)), END]; }
    n === steps.length - 1 ? box.close() : show(n + 1);
  }
  box.onclick = (e) => { const k = e.target.closest('[data-tour]')?.dataset.tour; if (k === 'next') next(); else if (k === 'back') show(n - 1); else if (k === 'skip') box.close(); };
  box.onkeydown = (e) => { if (e.key === 'ArrowRight' && n < steps.length - 1) next(); else if (e.key === 'ArrowLeft' && n > 0) show(n - 1); };
  box.onclose = () => { remember(); const done = n === steps.length - 1; if (getView() !== from) go(from); scrollTo({ top: 0, behavior: 'instant' }); onClose(done); };
  addEventListener('resize', () => place(true)); addEventListener('scroll', () => place(false), { passive: true });
  new ResizeObserver(() => place(false)).observe(document.body);
  return { open() { from = getView(); steps = [WELCOME, END]; box.showModal(); show(0); } };
}
