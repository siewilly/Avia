import { createAudioPlayer } from './audio-player.js';
import { AUDIO_SRC } from './config/pet.config.js';
import { initEmbedPetting } from './embed-petting.js';
import { startObsLiveListener } from './live-listener.js';
import { createPetAnimator } from './pet-animator.js';
import { bindPetControls } from './pet-controls.js';

const isEmbedHome = new URLSearchParams(window.location.search).get('embed') === 'home';
const stageEl = document.getElementById('stage');
const petEl = document.getElementById('pet');
const reminderEl = document.getElementById('mealReminder');

const audioPlayer = createAudioPlayer({
  src: AUDIO_SRC,
  enabled: !isEmbedHome,
});

const animator = createPetAnimator({ petEl, audioPlayer });
bindPetControls({
  petEl,
  animator,
  audioPlayer,
  enableClickHappy: !isEmbedHome,
});

if (isEmbedHome) {
  // Embedded homepage preview enables interactive stroking gestures and
  // receives feed/level-up signals from the parent page without OBS audio/reminders.
  document.body.classList.add('embed-home');
  initEmbedPetting({ stageEl, petEl, animator });
} else {
  startObsLiveListener({ animator, reminderEl });
}
