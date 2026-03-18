import { MessageTypes, Timing } from '../../shared/constants.js';
import { sendToBackground } from '../../shared/messaging.js';
import { formatTimeDisplay } from '../../shared/time-utils.js';

/**
 * Create log-off ritual overlay
 */
export function createLogoffRitualOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';

  const settings = data.settings || {};
  const bedtimeDisplay = formatTimeDisplay(settings.bedtime || '22:30');

  container.innerHTML = `
    <div class="overlay-card">
      <h1 class="overlay-title">Time to log off</h1>
      <p class="overlay-subtitle">
        Work day complete. What's the <strong class="text-accent">one thing</strong>
        you want to do for yourself this evening?
      </p>

      <label class="overlay-label">Your evening intention</label>
      <input
        type="text"
        class="overlay-input"
        id="evening-task"
        placeholder="e.g., Work on my side project for 30 min"
        autofocus
      />

      <label class="overlay-label">Break it down into tiny steps (optional)</label>
      <div id="micro-actions-container">
        <input
          type="text"
          class="overlay-input"
          placeholder="First tiny step..."
          data-index="0"
        />
        <input
          type="text"
          class="overlay-input"
          placeholder="Next step..."
          data-index="1"
        />
        <input
          type="text"
          class="overlay-input"
          placeholder="Final step..."
          data-index="2"
        />
      </div>

      <button
        class="overlay-button"
        id="logoff-submit"
        data-text="Start my evening"
        disabled
      >
        Start my evening (${Timing.BUTTON_DELAY_SECONDS})
      </button>

      <p class="text-muted mt-16" style="font-size: 12px;">
        I'll gently remind you until bedtime at ${bedtimeDisplay}.
      </p>
    </div>
  `;

  const taskInput = container.querySelector('#evening-task');
  const microInputs = container.querySelectorAll('#micro-actions-container input');
  const button = container.querySelector('#logoff-submit');

  // Setup 4-second button delay
  setupButtonDelay(button);

  // Enable button when task input has value
  taskInput.addEventListener('input', () => {
    button.dataset.valid = taskInput.value.trim().length > 0;
  });

  // Handle submit
  button.addEventListener('click', async () => {
    const eveningTask = taskInput.value.trim();
    if (!eveningTask) return;

    // Collect non-empty micro actions
    const microActions = Array.from(microInputs)
      .map(input => input.value.trim())
      .filter(text => text.length > 0);

    button.disabled = true;
    button.textContent = 'Starting evening mode...';

    const response = await sendToBackground(MessageTypes.COMPLETE_LOGOFF, {
      eveningTask,
      microActions
    });

    if (response?.success) {
      onClose();
    } else {
      button.disabled = false;
      button.textContent = 'Start my evening';
    }
  });

  // Handle enter key on main task input
  taskInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      microInputs[0].focus();
    }
  });

  // Handle enter on micro action inputs
  microInputs.forEach((input, index) => {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (index < microInputs.length - 1) {
          microInputs[index + 1].focus();
        } else if (!button.disabled && taskInput.value.trim()) {
          button.click();
        }
      }
    });
  });

  return container;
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
      if (button.dataset.valid === 'true') {
        button.disabled = false;
      }
      clearInterval(interval);

      const observer = new MutationObserver(() => {
        button.disabled = button.dataset.valid !== 'true';
      });
      observer.observe(button, { attributes: true, attributeFilter: ['data-valid'] });
    }
  }, 1000);
}
