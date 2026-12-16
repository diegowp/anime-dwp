import fs from 'node:fs/promises';
import path from 'node:path';

const SAMPLE_RATE = 24000;
const AUDIO_LIB_VERSION = 'v1';

function floatToWavBuffer(samples: Float32Array, sampleRate = SAMPLE_RATE): Buffer {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

/** Deterministic pseudo-random generator for smooth noise synthesis */
function makeRng(seed = 1337): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

/** Warm wooden bubble pop (highlights / labels / question marks) */
function synthPopSfx(): Float32Array {
  const dur = 0.14;
  const n = Math.floor(dur * SAMPLE_RATE);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 310 + 420 * (1 - Math.exp(-t * 36));
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.sin(Math.min(1, t / 0.008) * (Math.PI / 2)) * Math.exp(-t * 30);
    const wave = Math.sin(phase) * 0.8 + Math.sin(phase * 2) * 0.2;
    out[i] = wave * env * 0.52;
  }
  return out;
}

/** Soft organic graphite-on-paper double sketch stroke (cutaway / zoomInset) */
function synthPencilSfx(): Float32Array {
  const dur = 0.28;
  const n = Math.floor(dur * SAMPLE_RATE);
  const out = new Float32Array(n);
  const rand = makeRng(4201);
  let lp1 = 0;
  let lp2 = 0;
  let prevLp = 0;

  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    // Two gentle overlapping paper strokes
    const stroke1 = t < 0.14 ? Math.sin((t / 0.14) * Math.PI) : 0;
    const stroke2 = t >= 0.09 && t < 0.26 ? Math.sin(((t - 0.09) / 0.17) * Math.PI) : 0;
    const env = Math.max(stroke1 * 0.9, stroke2 * 0.72);

    const white = rand();
    // Bandpass approximation (~1.2kHz..3.2kHz soft paper grit)
    lp1 += 0.36 * (white - lp1);
    lp2 += 0.14 * (lp1 - lp2);
    const band = lp1 - lp2;
    const smooth = (band + prevLp) * 0.5;
    prevLp = band;

    out[i] = smooth * env * 0.65;
  }
  return out;
}

/** Silky airy whoosh sweep (airflow / water flow / steam) */
function synthWhooshSfx(): Float32Array {
  const dur = 0.38;
  const n = Math.floor(dur * SAMPLE_RATE);
  const out = new Float32Array(n);
  const rand = makeRng(7711);
  let lp = 0;
  let hp = 0;

  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const p = t / dur;
    const env = Math.sin(p * Math.PI) * Math.pow(Math.sin(p * Math.PI), 0.45);
    const cutoff = 0.05 + 0.24 * Math.sin(p * Math.PI);
    const noise = rand();
    lp += cutoff * (noise - lp);
    hp += 0.025 * (lp - hp);
    const airy = lp - hp;
    out[i] = airy * env * 0.85;
  }
  return out;
}

/** Gentle warm marimba-bell double chime (celebration finale) */
function synthChimeSfx(): Float32Array {
  const dur = 0.58;
  const n = Math.floor(dur * SAMPLE_RATE);
  const out = new Float32Array(n);
  const notes = [
    { start: 0.0, freq: 523.25 }, // C5
    { start: 0.11, freq: 659.25 }, // E5
    { start: 0.22, freq: 783.99 }, // G5
  ];

  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    let sum = 0;
    for (const note of notes) {
      if (t < note.start) continue;
      const lt = t - note.start;
      const env = Math.min(1, lt / 0.008) * Math.exp(-lt * 8.5);
      sum +=
        (Math.sin(2 * Math.PI * note.freq * lt) * 0.78 +
          Math.sin(2 * Math.PI * note.freq * 2 * lt) * 0.16) *
        env;
    }
    out[i] = sum * 0.32;
  }
  return out;
}

/** Helper to add a warm plucked kalimba/marimba note with seamless wraparound */
function addPluckNote(
  buf: Float32Array,
  startSec: number,
  freq: number,
  amp: number,
  decayRate = 6.2
) {
  const total = buf.length;
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const durSamples = Math.floor(0.95 * SAMPLE_RATE);
  for (let k = 0; k < durSamples; k++) {
    const t = k / SAMPLE_RATE;
    const env = Math.min(1, t / 0.007) * Math.exp(-t * decayRate);
    if (env < 0.001) break;
    const wave =
      Math.sin(2 * Math.PI * freq * t) * 0.82 +
      Math.sin(2 * Math.PI * freq * 2 * t) * 0.14 * Math.exp(-t * 14) +
      Math.sin(2 * Math.PI * freq * 3 * t) * 0.04 * Math.exp(-t * 22);
    const idx = (startIdx + k) % total;
    buf[idx] += wave * env * amp;
  }
}

/** Helper to add a soft warm felt/Rhodes sustained chord with seamless loop wraparound */
function addWarmChord(
  buf: Float32Array,
  startSec: number,
  durSec: number,
  freqs: number[],
  amp: number
) {
  const total = buf.length;
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  for (let k = 0; k < len; k++) {
    const t = k / SAMPLE_RATE;
    const attack = Math.min(1, t / 0.12);
    const release = Math.min(1, (durSec - t) / 0.25);
    const tremolo = 0.92 + 0.08 * Math.sin(2 * Math.PI * 3.2 * t);
    const env = attack * Math.max(0, release) * tremolo;
    let sum = 0;
    for (const f of freqs) {
      sum +=
        Math.sin(2 * Math.PI * f * t) * 0.78 +
        Math.sin(2 * Math.PI * f * 2 * t) * 0.12 * Math.exp(-t * 2.5);
    }
    const idx = (startIdx + k) % total;
    buf[idx] += (sum / freqs.length) * env * amp;
  }
}

/** 16-second seamless "Curioso" educational kalimba/marimba loop (120 BPM) */
function synthBgmCurious(): Float32Array {
  const dur = 16.0;
  const buf = new Float32Array(Math.floor(dur * SAMPLE_RATE));
  // 4 bars x 4 beats (0.5s per beat), Cmaj7 -> Am7 -> Fmaj7 -> G6 (repeated twice)
  const chords = [
    { bass: 130.81, arp: [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 523.25, 392.0] },
    { bass: 110.0, arp: [220.0, 261.63, 329.63, 392.0, 329.63, 261.63, 440.0, 329.63] },
    { bass: 87.31, arp: [174.61, 220.0, 261.63, 329.63, 261.63, 220.0, 349.23, 261.63] },
    { bass: 98.0, arp: [196.0, 246.94, 293.66, 329.63, 293.66, 246.94, 392.0, 293.66] },
  ];

  for (let rep = 0; rep < 2; rep++) {
    chords.forEach((ch, barIdx) => {
      const barStart = (rep * 4 + barIdx) * 2.0;
      addWarmChord(buf, barStart, 2.0, [ch.bass * 2, ch.arp[1], ch.arp[2]], 0.14);
      addPluckNote(buf, barStart, ch.bass, 0.24, 3.6);
      addPluckNote(buf, barStart + 1.0, ch.bass, 0.18, 4.0);
      ch.arp.forEach((freq, step) => {
        addPluckNote(buf, barStart + step * 0.25, freq * 2, step % 2 === 0 ? 0.16 : 0.11, 7.5);
      });
    });
  }

  return normalizeBuffer(buf, 0.68);
}

/** 16-second seamless "Animado" light Shorts/Reels pizzicato loop */
function synthBgmUpbeat(): Float32Array {
  const dur = 16.0;
  const buf = new Float32Array(Math.floor(dur * SAMPLE_RATE));
  const chords = [
    { bass: 196.0, notes: [392.0, 493.88, 587.33, 783.99] }, // G
    { bass: 164.81, notes: [329.63, 392.0, 493.88, 659.25] }, // Em
    { bass: 130.81, notes: [261.63, 329.63, 392.0, 523.25] }, // C
    { bass: 146.83, notes: [293.66, 369.99, 440.0, 587.33] }, // D
  ];

  const pattern = [0, 2, 1, 3, 2, 1, 3, 2];
  for (let rep = 0; rep < 2; rep++) {
    chords.forEach((ch, barIdx) => {
      const barStart = (rep * 4 + barIdx) * 2.0;
      addPluckNote(buf, barStart, ch.bass, 0.26, 4.5);
      addPluckNote(buf, barStart + 0.75, ch.bass * 1.5, 0.16, 5.5);
      addPluckNote(buf, barStart + 1.0, ch.bass, 0.22, 4.5);
      pattern.forEach((nIdx, step) => {
        const amp = step % 2 === 0 ? 0.18 : 0.12;
        addPluckNote(buf, barStart + step * 0.25, ch.notes[nIdx], amp, 8.8);
      });
    });
  }

  return normalizeBuffer(buf, 0.68);
}

/** 16-second seamless "Calmo" warm Rhodes ambient chords */
function synthBgmCalm(): Float32Array {
  const dur = 16.0;
  const buf = new Float32Array(Math.floor(dur * SAMPLE_RATE));
  const chords = [
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [130.81, 196.0, 246.94, 329.63], // Cmaj7
    [146.83, 220.0, 261.63, 349.23], // Dm7
    [130.81, 196.0, 246.94, 293.66], // Cmaj9
  ];

  chords.forEach((notes, idx) => {
    const start = idx * 4.0;
    addWarmChord(buf, start, 4.05, notes, 0.28);
    addPluckNote(buf, start + 0.5, notes[3] * 2, 0.08, 4.2);
    addPluckNote(buf, start + 2.5, notes[2] * 2, 0.07, 4.2);
  });

  return normalizeBuffer(buf, 0.6);
}

function normalizeBuffer(buf: Float32Array, peakTarget = 0.7): Float32Array {
  let maxAbs = 0.001;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const scale = peakTarget / maxAbs;
  for (let i = 0; i < buf.length; i++) {
    buf[i] *= scale;
  }
  return buf;
}

export function getAudioLibraryDir(projectsRoot: string): string {
  return path.join(projectsRoot, '_audio_library');
}

/**
 * Ensures all built-in studio SFX and seamless BGM WAV files exist in projects/_audio_library/
 * so both live browser preview (/media/_audio_library/...) and FFmpeg Full HD export use them.
 */
export async function ensureAudioLibrary(projectsRoot: string): Promise<void> {
  const libDir = getAudioLibraryDir(projectsRoot);
  const stampPath = path.join(libDir, `.ready_${AUDIO_LIB_VERSION}`);
  try {
    await fs.access(stampPath);
    return;
  } catch {
    // Generate library files
  }

  await fs.mkdir(libDir, { recursive: true });

  const assets: Array<{ name: string; synth: () => Float32Array }> = [
    { name: 'sfx_pop.wav', synth: synthPopSfx },
    { name: 'sfx_pencil.wav', synth: synthPencilSfx },
    { name: 'sfx_whoosh.wav', synth: synthWhooshSfx },
    { name: 'sfx_chime.wav', synth: synthChimeSfx },
    { name: 'bgm_curious.wav', synth: synthBgmCurious },
    { name: 'bgm_upbeat.wav', synth: synthBgmUpbeat },
    { name: 'bgm_calm.wav', synth: synthBgmCalm },
  ];

  for (const asset of assets) {
    const wav = floatToWavBuffer(asset.synth(), SAMPLE_RATE);
    await fs.writeFile(path.join(libDir, asset.name), wav);
  }

  await fs.writeFile(stampPath, new Date().toISOString(), 'utf-8');
  console.log(`🎵 Biblioteca sonora de estúdio pronta (${assets.length} arquivos WAV em _audio_library)`);
}
