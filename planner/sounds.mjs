// Focus sounds, made by calculation: no audio files and nothing to download.
export const SOUNDS = { rain: 'Rain', waves: 'Waves', fire: 'Fireplace', soft: 'Soft noise' };
const KEY = 'shapeday.sound', SECONDS = 20;

export function readSound() {
  let s = {}; try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* none */ }
  return { kind: Object.hasOwn(SOUNDS, s.kind) ? s.kind : '', volume: s.volume >= 0 && s.volume <= 1 ? s.volume : 0.5 };
}
export const writeSound = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* blocked */ } };

// One loop of a sound. The end is blended into the start, so the join cannot be heard.
export function samples(kind, rate) {
  const n = SECONDS * rate, fade = rate, out = new Float32Array(n + fade), noise = () => Math.random() * 2 - 1;
  let brown = 0, low = 0, slow = 0;
  for (let i = 0; i < out.length; i++) {
    const w = noise(), t = i / rate;
    brown = brown * 0.985 + w * 0.12; low += (w - low) * 0.35; slow += (low - slow) * 0.02;
    if (kind === 'rain') out[i] = (low - slow) * 0.9 + brown * 0.12;
    else if (kind === 'waves') { const swell = (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / 10)) ** 2; out[i] = brown * (0.18 + 0.75 * swell) + (low - slow) * 0.3 * swell ** 2; }
    else if (kind === 'fire') out[i] = brown * 0.38 + low * 0.05;
    else out[i] = brown * 0.8;
  }
  // Drops and crackles: short clicks that die away quickly.
  const clicks = { rain: 45, fire: 7 }[kind] || 0;
  for (let c = 0; c < clicks * SECONDS; c++) {
    const at = Math.floor(Math.random() * (n - rate / 10)) + fade / 2, size = kind === 'rain' ? 0.12 * Math.random() : 0.6 * Math.random() ** 3, life = rate * (kind === 'rain' ? 0.002 : 0.004);
    for (let i = 0; i < life * 6 && at + i < n; i++) out[Math.floor(at) + i] += noise() * size * Math.exp(-i / life);
  }
  for (let i = 0; i < fade; i++) { const k = i / fade; out[i] = out[i] * Math.sqrt(k) + out[n + i] * Math.sqrt(1 - k); }
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  const loop = out.slice(0, n); if (peak > 0.95) for (let i = 0; i < n; i++) loop[i] *= 0.95 / peak;
  return loop;
}

export function createPlayer() {
  let ctx = null, now = null; // {kind, gain, source}
  const kept = {};
  function stop() { if (!now) return; const { gain, source } = now; now = null; gain.gain.setTargetAtTime(0, ctx.currentTime, 0.25); source.stop(ctx.currentTime + 1.5); }
  return {
    play(kind, volume) {
      ctx ??= new AudioContext(); ctx.resume().catch(() => {});
      if (now?.kind !== kind) {
        stop();
        if (!kept[kind]) { const data = samples(kind, ctx.sampleRate); kept[kind] = ctx.createBuffer(1, data.length, ctx.sampleRate); kept[kind].copyToChannel(data, 0); }
        const source = ctx.createBufferSource(), gain = ctx.createGain(); source.buffer = kept[kind]; source.loop = true; gain.gain.value = 0;
        source.connect(gain).connect(ctx.destination); source.start(); now = { kind, gain, source };
      }
      now.gain.gain.setTargetAtTime(volume ** 2, ctx.currentTime, 0.4); // squared, so the slider feels even to the ear
    },
    stop,
    wake: () => { if (now && ctx.state === 'suspended') ctx.resume().catch(() => {}); },
    get state() { return now ? `${now.kind} ${ctx.state}` : 'off'; },
  };
}
