export function startRinging() {
  const AudioContextType = window.AudioContext;
  if (!AudioContextType) return () => {};
  const audio = new AudioContextType();

  const chime = () => {
    const start = audio.currentTime;
    for (const [offset, frequency] of [
      [0, 659.25],
      [0.18, 783.99],
    ] as const) {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, start + offset);
      gain.gain.linearRampToValueAtTime(0.08, start + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.5);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(start + offset);
      oscillator.stop(start + offset + 0.55);
    }
  };

  chime();
  const timer = setInterval(chime, 2500);
  return () => {
    clearInterval(timer);
    void audio.close();
  };
}
