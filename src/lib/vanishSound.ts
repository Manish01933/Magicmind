/**
 * Shared vanish/shatter sound controller backed by /dragon.mp3 (served from src/dragon.mp3.mp3).
 * Safely primes audio playback on the first user touch gesture so delayed remote shatters
 * play reliably on Android Chrome & iOS Safari.
 */
let sharedAudio: HTMLAudioElement | null = null;
let sharedUnlocked = false;

function getAudio(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  if (!sharedAudio) {
    const audio = new Audio('/dragon.mp3');
    audio.preload = 'auto';
    sharedAudio = audio;
  }
  return sharedAudio;
}

export function primeVanishSound(): void {
  if (sharedUnlocked) return;
  const audio = getAudio();
  if (!audio) return;
  try {
    audio.muted = true;
    audio.volume = 0;
    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        audio.pause();
        audio.currentTime = 0;
        audio.muted = false;
        audio.volume = 1;
        sharedUnlocked = true;
      }).catch(() => {
        audio.muted = false;
        audio.volume = 1;
      });
    } else {
      audio.muted = false;
      audio.volume = 1;
    }
  } catch {
    audio.muted = false;
    audio.volume = 1;
  }
}

export function playVanishSound(): void {
  const audio = getAudio();
  if (!audio) return;
  try {
    audio.muted = false;
    audio.volume = 1;
    audio.currentTime = 0;
    void audio.play().catch(() => {});
  } catch {
    // ignore if browser blocks autoplay
  }
}

export function stopVanishSound(): void {
  if (!sharedAudio) return;
  try {
    sharedAudio.pause();
    sharedAudio.currentTime = 0;
  } catch {
    // ignore
  }
}
