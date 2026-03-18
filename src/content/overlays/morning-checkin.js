import { MessageTypes, Timing } from '../../shared/constants.js';
import { sendToBackground } from '../../shared/messaging.js';

/**
 * Create morning check-in overlay
 */
export function createMorningCheckinOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';

  const now = new Date();
  const greeting = getGreeting(now.getHours());

  container.innerHTML = `
    <div class="overlay-card">
      <h1 class="overlay-title">${greeting}</h1>
      <p class="overlay-subtitle">
        What's the one thing you want to make sure happens today?
      </p>

      <label class="overlay-label">Your intention for today</label>
      <input
        type="text"
        class="overlay-input"
        id="morning-intention"
        placeholder="e.g., Finish the project proposal"
        autofocus
      />

      <button
        class="overlay-button"
        id="morning-submit"
        data-text="Let's do this"
        disabled
      >
        Let's do this (${Timing.BUTTON_DELAY_SECONDS})
      </button>

      <p class="text-muted mt-16" style="font-size: 12px;">
        This helps you stay focused on what matters.
      </p>
    </div>
  `;

  const input = container.querySelector('#morning-intention');
  const button = container.querySelector('#morning-submit');

  // Setup 4-second button delay
  setupButtonDelay(button);

  // Enable button when input has value
  input.addEventListener('input', () => {
    // Button enabled state is controlled by delay, but we track validity
    button.dataset.valid = input.value.trim().length > 0;
  });

  // Handle submit
  button.addEventListener('click', async () => {
    const intention = input.value.trim();
    if (!intention) return;

    button.disabled = true;
    button.textContent = 'Setting intention...';

    const response = await sendToBackground(MessageTypes.SET_MORNING_INTENTION, {
      intention
    });

    if (response?.success) {
      onClose();
    } else {
      button.disabled = false;
      button.textContent = 'Let\'s do this';
    }
  });

  // Handle enter key
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !button.disabled && input.value.trim()) {
      button.click();
    }
  });

  return container;
}

/**
 * Get time-appropriate greeting
 */
function getGreeting(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Setup 4-second button delay
 */
function setupButtonDelay(button) {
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
      // Only enable if input is valid
      if (button.dataset.valid === 'true') {
        button.disabled = false;
      }
      clearInterval(interval);

      // Watch for future validity changes
      const checkValidity = () => {
        button.disabled = button.dataset.valid !== 'true';
      };

      // Create a mutation observer to watch for validity changes
      const observer = new MutationObserver(checkValidity);
      observer.observe(button, { attributes: true, attributeFilter: ['data-valid'] });
    }
  }, 1000);
}
