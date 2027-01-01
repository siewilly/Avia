import { createAudioPlayer } from './audio-player.js';
import { AUDIO_SRC } from './config/pet.config.js';
import { startObsLiveListener } from './live-listener.js';
import { createPetAnimator } from './pet-animator.js';
import { bindPetControls } from './pet-controls.js';

const isEmbedHome = new URLSearchParams(window.location.search).get('embed') === 'home';
const petEl = document.getElementById('pet');
const reminderEl = document.getElementById('mealReminder');

const audioPlayer = createAudioPlayer({
  src: AUDIO_SRC,
  enabled: !isEmbedHome,
});

const animator = createPetAnimator({ petEl, audioPlayer });
bindPetControls({ petEl, animator, audioPlayer });

if (isEmbedHome) {
  // Embedded homepage preview receives animations solely via postMessage
  // from the parent page; skip live events, sound, and meal reminders.
  document.body.classList.add('embed-home');
} else {
  startObsLiveListener({ animator, reminderEl });
}
