import { MessageTypes } from '../../shared/constants.js';
import { sendToBackground } from '../../shared/messaging.js';

/**
 * Create evening prompt overlay
 */
export function createEveningPromptOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';

  const today = data.today || {};
  const eveningTask = today.eveningTask || 'your evening intention';
  const microActions = today.microActions || [];

  container.innerHTML = `
    <div class="overlay-card">
      <h1 class="overlay-title">Gentle reminder</h1>
      <p class="overlay-subtitle">
        You wanted to: <strong class="text-accent">${escapeHtml(eveningTask)}</strong>
      </p>

      ${microActions.length > 0 ? `
        <ul class="micro-actions-list">
          ${microActions.map((action, index) => `
            <li class="micro-action-item">
              <input
                type="checkbox"
                class="micro-action-checkbox"
                id="action-${index}"
                ${action.done ? 'checked' : ''}
                data-index="${index}"
              />
              <label
                for="action-${index}"
                class="micro-action-text ${action.done ? 'done' : ''}"
              >
                ${escapeHtml(action.text)}
              </label>
            </li>
          `).join('')}
        </ul>
      ` : ''}

      <div style="display: flex; gap: 12px; margin-top: 24px;">
        <button class="overlay-button" id="did-it-button" style="flex: 1;">
          I did it ✓
        </button>
        <button class="overlay-button overlay-button-secondary" id="dismiss-button" style="flex: 1;">
          Not yet
        </button>
      </div>

      <p class="text-muted mt-16" style="font-size: 12px;">
        Honor system. I trust you.
      </p>
    </div>
  `;

  const didItButton = container.querySelector('#did-it-button');
  const dismissButton = container.querySelector('#dismiss-button');
  const checkboxes = container.querySelectorAll('.micro-action-checkbox');

  // Handle checkbox changes
  checkboxes.forEach(checkbox => {
    checkbox.addEventListener('change', async () => {
      const index = parseInt(checkbox.dataset.index);
      const label = checkbox.nextElementSibling;

      if (checkbox.checked) {
        label.classList.add('done');
      } else {
        label.classList.remove('done');
      }

      await sendToBackground(MessageTypes.COMPLETE_MICRO_ACTION, {
        index,
        done: checkbox.checked
      });
    });
  });

  // Handle "I did it"
  didItButton.addEventListener('click', async () => {
    // Mark all actions as done
    checkboxes.forEach(async (checkbox, index) => {
      if (!checkbox.checked) {
        checkbox.checked = true;
        await sendToBackground(MessageTypes.COMPLETE_MICRO_ACTION, {
          index,
          done: true
        });
      }
    });

    // Show brief celebration
    didItButton.textContent = 'Well done! 🌟';
    didItButton.disabled = true;

    setTimeout(() => {
      onClose();
    }, 1000);
  });

  // Handle dismiss
  dismissButton.addEventListener('click', async () => {
    const response = await sendToBackground(MessageTypes.DISMISS_PROMPT);

    if (response?.triggerTiredBrain) {
      // Close this overlay, tired brain will be triggered by background
      onClose();
    } else {
      onClose();
    }
  });

  return container;
}

/**
 * Escape HTML to prevent XSS
 */
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
