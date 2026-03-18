import { MessageTypes, Timing } from '../../shared/constants.js';
import { sendToBackground } from '../../shared/messaging.js';

/**
 * Create tired brain overlay with breathing exercise
 */
export function createTiredBrainOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';

  container.innerHTML = `
    <div class="overlay-card">
      <h1 class="overlay-title">Your brain might be tired</h1>
      <p class="overlay-subtitle">
        You've dismissed the reminder a few times. That's okay.<br>
        Let's take a breath together.
      </p>

      <div class="breathing-circle" id="breathing-circle"></div>

      <p class="breathing-text" id="breathing-text">Breathe in...</p>

      <div id="breathing-controls">
        <button
          class="overlay-button"
          id="continue-button"
          data-text="I'm ready to continue"
          disabled
        >
          I'm ready to continue (${Timing.BUTTON_DELAY_SECONDS})
        </button>

        <button
          class="overlay-button overlay-button-secondary mt-16"
          id="rest-button"
        >
          Actually, I'll rest instead
        </button>
      </div>

      <p class="text-muted mt-24" style="font-size: 12px;">
        No judgment. Just a pause.
      </p>
    </div>
  `;

  const breathingText = container.querySelector('#breathing-text');
  const continueButton = container.querySelector('#continue-button');
  const restButton = container.querySelector('#rest-button');

  // Breathing animation text sync
  startBreathingTextAnimation(breathingText);

  // Setup delayed button
  setupButtonDelay(continueButton, () => true);

  // Handle continue
  continueButton.addEventListener('click', () => {
    onClose();
  });

  // Handle rest
  restButton.addEventListener('click', async () => {
    // User chose to rest - acknowledge and close
    container.querySelector('.overlay-card').innerHTML = `
      <h1 class="overlay-title">Rest well</h1>
      <p class="overlay-subtitle">
        Tomorrow is a fresh start.<br>
        The work will wait for a rested you.
      </p>
      <p class="whisper-message">
        "Almost everything will work again if you unplug it for a few minutes, including you."
      </p>
      <p class="text-muted">— Anne Lamott</p>
    `;

    setTimeout(() => {
      onClose();
    }, 4000);
  });

  return container;
}

/**
 * Animate breathing instruction text
 */
function startBreathingTextAnimation(element) {
  const phases = [
    { text: 'Breathe in...', duration: 4000 },
    { text: 'Hold...', duration: 4000 },
    { text: 'Breathe out...', duration: 4000 },
    { text: 'Hold...', duration: 4000 }
  ];

  let currentPhase = 0;

  function updateText() {
    element.textContent = phases[currentPhase].text;
    currentPhase = (currentPhase + 1) % phases.length;
  }

  updateText();

  // 4-7-8 timing pattern (simplified to 4-4-4-4 for consistency)
  setInterval(() => {
    updateText();
  }, 4000);
}

/**
 * Setup button delay
 */
function setupButtonDelay(button, isValidFn) {
  button.disabled = true;
  let countdown = Timing.BUTTON_DELAY_SECONDS;
  const originalText = button.dataset.text;

  button.textContent = `${originalText} (${countdown})`;

  const interval = setInterval(() => {
    countdown--;
    if (countdown > 0) {
      button.textContent = `${originalText} (${countdown})`;
    } else {
      button.textContent = originalText;
      if (isValidFn()) {
        button.disabled = false;
      }
      clearInterval(interval);
    }
  }, 1000);
}
