/** How long a direct call rings before it counts as missed. */
export const ringFor = 30_000;

type Note = { at: number; frequency: number; length: number };

const tones = {
  /** A rising chime: someone is calling you. */
  incoming: { every: 2500, notes: [note(0, 659.25, 0.5), note(0.18, 783.99, 0.5)] },
  /** A low, steady tone: your call is ringing someone. */
  outgoing: { every: 3000, notes: [note(0, 440, 1), note(0, 480, 1)] },
} satisfies Record<string, { every: number; notes: Note[] }>;

/** Someone asks to be let in. */
const knock = [note(0, 783.99, 0.3), note(0.14, 987.77, 0.4)];

function note(at: number, frequency: number, length: number): Note {
  return { at, frequency, length };
}

function play(audio: AudioContext, notes: Note[]) {
  const start = audio.currentTime;
  for (const { at, frequency, length } of notes) {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start + at);
    gain.gain.linearRampToValueAtTime(0.06, start + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + at + length);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start + at);
    oscillator.stop(start + at + length + 0.05);
  }
}

/** Rings until the returned function is called. */
export function startRinging(kind: keyof typeof tones) {
  if (!window.AudioContext) return () => {};
  const audio = new AudioContext();
  const { every, notes } = tones[kind];
  play(audio, notes);
  const timer = setInterval(() => play(audio, notes), every);
  return () => {
    clearInterval(timer);
    void audio.close();
  };
}

export function playKnock() {
  if (!window.AudioContext) return;
  const audio = new AudioContext();
  play(audio, knock);
  setTimeout(() => void audio.close(), 1000);
}
