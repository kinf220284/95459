import { MessageTypes, Timing, DefaultLogoffRitual } from '../../shared/constants.js';
import { sendToBackground } from '../../shared/messaging.js';

/**
 * Create log-off ritual overlay - 3-step transition wizard
 * Step 1: Finishing Checklist
 * Step 2: Breathing Moment (transition pause)
 * Step 3: Confirm (show goal from morning)
 */
export function createLogoffRitualOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';

  const today = data.today || {};
  const eveningTask = today.eveningTask || null;
  const microActions = today.microActions || [];

  // Initial state
  let currentStep = 1;
  let checklistItems = DefaultLogoffRitual.map(() => false);
  let breathingTimer = null;

  container.innerHTML = `
    <div class="overlay-card">
      <!-- Progress dots -->
      <div class="progress-dots">
        <div class="progress-dot active" data-step="1"></div>
        <div class="progress-dot" data-step="2"></div>
        <div class="progress-dot" data-step="3"></div>
      </div>

      <!-- Step 1: Finishing Checklist -->
      <div class="ritual-step" id="step-1">
        <h1 class="overlay-title">Wrapping up your work day</h1>
        <p class="overlay-subtitle">Check off each item as you complete it</p>

        <div class="ritual-checklist" id="checklist-container">
          ${DefaultLogoffRitual.map((item, index) => `
            <label class="ritual-checklist-item">
              <input type="checkbox" data-index="${index}" />
              <span class="checkmark"></span>
              <span class="ritual-checklist-text">${item}</span>
            </label>
          `).join('')}
        </div>

        <button
          class="overlay-button"
          id="step1-continue"
          data-text="Continue"
          disabled
        >
          Continue (${Timing.BUTTON_DELAY_SECONDS})
        </button>
      </div>

      <!-- Step 2: Breathing Moment -->
      <div class="ritual-step hidden" id="step-2">
        <h1 class="overlay-title">Take a moment</h1>
        <p class="overlay-subtitle">Let work fade... your evening begins</p>

        <div class="breathing-circle"></div>
        <p class="breathing-text" id="breathing-instruction">Breathe in...</p>

        <button
          class="overlay-button overlay-button-secondary overlay-button-small"
          id="skip-breathing"
        >
          Skip
        </button>
      </div>

      <!-- Step 3: Confirm -->
      <div class="ritual-step hidden" id="step-3">
        <h1 class="overlay-title">Ready for your evening?</h1>

        ${eveningTask ? `
          <div class="ritual-goal-display">
            <p class="ritual-goal-label">Your goal:</p>
            <p class="ritual-goal-text">${eveningTask}</p>

            ${microActions.length > 0 ? `
              <p class="ritual-steps-label">Your steps:</p>
              <ul class="micro-actions-list">
                ${microActions.map(action => `
                  <li class="micro-action-item">
                    <span class="micro-action-checkbox-empty"></span>
                    <span class="micro-action-text">${action.text}</span>
                  </li>
                `).join('')}
              </ul>
            ` : ''}
          </div>
        ` : `
          <div class="ritual-goal-display">
            <p class="ritual-goal-text text-muted" style="font-style: italic;">
              Take time for yourself
            </p>
          </div>
        `}

        <button
          class="overlay-button"
          id="step3-confirm"
        >
          Let's go
        </button>
      </div>
    </div>
  `;

  // Elements
  const step1 = container.querySelector('#step-1');
  const step2 = container.querySelector('#step-2');
  const step3 = container.querySelector('#step-3');
  const progressDots = container.querySelectorAll('.progress-dot');
  const checkboxes = container.querySelectorAll('#checklist-container input[type="checkbox"]');
  const step1Button = container.querySelector('#step1-continue');
  const skipButton = container.querySelector('#skip-breathing');
  const confirmButton = container.querySelector('#step3-confirm');
  const breathingText = container.querySelector('#breathing-instruction');

  // Setup button delay for step 1
  setupButtonDelay(step1Button, () => {
    // After delay, enable only if all items checked OR at least some time passed
    return checklistItems.every(checked => checked);
  });

  // Handle checklist item clicks
  checkboxes.forEach((checkbox, index) => {
    checkbox.addEventListener('change', () => {
      checklistItems[index] = checkbox.checked;
      // Update button state after delay period ends
      step1Button.dataset.valid = checklistItems.every(c => c) ? 'true' : 'false';
    });
  });

  // Step 1 continue button
  step1Button.addEventListener('click', () => {
    if (step1Button.disabled) return;
    goToStep(2);
  });

  // Step 2: Breathing animation with auto-advance
  function startBreathingAnimation() {
    let phase = 0;
    const phases = ['Breathe in...', 'Hold...', 'Breathe out...', 'Rest...'];

    // Cycle through breathing phases
    const breatheInterval = setInterval(() => {
      phase = (phase + 1) % phases.length;
      breathingText.textContent = phases[phase];
    }, 2000);

    // Auto-advance after 12 seconds
    breathingTimer = setTimeout(() => {
      clearInterval(breatheInterval);
      goToStep(3);
    }, 12000);

    // Store interval for cleanup
    breathingTimer.interval = breatheInterval;
  }

  // Skip breathing button
  skipButton.addEventListener('click', () => {
    if (breathingTimer) {
      clearTimeout(breathingTimer);
      if (breathingTimer.interval) clearInterval(breathingTimer.interval);
    }
    goToStep(3);
  });

  // Step 3 confirm button
  confirmButton.addEventListener('click', async () => {
    confirmButton.disabled = true;
    confirmButton.textContent = 'Starting evening mode...';

    // Complete the logoff ritual (no longer setting evening task here)
    const response = await sendToBackground(MessageTypes.COMPLETE_LOGOFF, {
      // eveningTask already set in morning, just complete the ritual
      ritualCompleted: true
    });

    if (response?.success) {
      onClose();
    } else {
      confirmButton.disabled = false;
      confirmButton.textContent = 'Let\'s go';
    }
  });

  // Navigate between steps
  function goToStep(step) {
    currentStep = step;

    // Update visibility
    step1.classList.toggle('hidden', step !== 1);
    step2.classList.toggle('hidden', step !== 2);
    step3.classList.toggle('hidden', step !== 3);

    // Update progress dots
    progressDots.forEach((dot, index) => {
      dot.classList.toggle('active', index < step);
    });

    // Start breathing animation when entering step 2
    if (step === 2) {
      startBreathingAnimation();
    }
  }

  return container;
}

/**
 * Setup button delay with custom validation
 */
function setupButtonDelay(button, validateFn) {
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
      // Enable if validation passes
      if (validateFn()) {
        button.disabled = false;
      }
      clearInterval(interval);

      // Watch for future validity changes
      const observer = new MutationObserver(() => {
        button.disabled = !validateFn();
      });
      observer.observe(button, { attributes: true, attributeFilter: ['data-valid'] });
    }
  }, 1000);
}
