export function createAudioPlayer({ src, enabled = true }) {
  const audio = enabled ? new Audio(src) : null;
  if (audio) {
    audio.preload = 'auto';
  }

  function play() {
    if (!audio) return;
    try {
      audio.pause();
      audio.currentTime = 0;
      const playback = audio.play();
      if (playback && typeof playback.catch === 'function') {
        playback.catch((err) => console.warn('Avia feed sound could not play:', err));
      }
    } catch (err) {
      console.warn('Avia feed sound could not play:', err);
    }
  }

  return { play };
}
