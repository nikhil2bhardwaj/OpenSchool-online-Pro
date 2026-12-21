export function createAudioEngine({ enabled = true } = {}) {
  let audioEnabled = Boolean(enabled);
  let context = null;

  function getContext() {
    if (!audioEnabled) return null;
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!context) context = new AudioContextClass();
    if (context.state === "suspended") context.resume().catch(() => {});
    return context;
  }

  function tone(ctx, frequency, start, duration, { type = "sine", gain = 0.05, endFrequency } = {}) {
    const oscillator = ctx.createOscillator();
    const volume = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(gain, start + 0.008);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(volume).connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  function play(name = "click") {
    const ctx = getContext();
    if (!ctx) return false;
    const now = ctx.currentTime;
    if (name === "log") {
      tone(ctx, 523.25, now, 0.09, { gain: 0.045 });
      tone(ctx, 659.25, now + 0.09, 0.12, { gain: 0.045 });
    } else if (name === "drop") {
      tone(ctx, 800, now, 0.035, { endFrequency: 380, gain: 0.035 });
    } else if (name === "fault") {
      tone(ctx, 180, now, 0.22, { type: "sawtooth", gain: 0.12 });
    } else if (name === "success") {
      tone(ctx, 659.25, now, 0.1, { gain: 0.04 });
      tone(ctx, 783.99, now + 0.1, 0.14, { gain: 0.04 });
    } else {
      tone(ctx, 240, now, 0.012, { type: "triangle", gain: 0.025, endFrequency: 150 });
    }
    return true;
  }

  return {
    play,
    setEnabled(value) {
      audioEnabled = Boolean(value);
      if (!audioEnabled && context?.state === "running") context.suspend().catch(() => {});
    },
    get enabled() { return audioEnabled; },
    destroy() {
      if (context) context.close().catch(() => {});
      context = null;
    }
  };
}

let sharedAudioEngine = null;

export function playFoley(name) {
  if (!sharedAudioEngine) sharedAudioEngine = createAudioEngine();
  return sharedAudioEngine.play(name);
}

export function destroySharedAudio() {
  sharedAudioEngine?.destroy();
  sharedAudioEngine = null;
}
