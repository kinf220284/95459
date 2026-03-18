/**
 * Popup script
 * Note: Using inline constants since popup scripts load via HTML
 */

// Constants
const MessageTypes = {
  GET_STATE: 'GET_STATE',
  TOGGLE_MUTE: 'TOGGLE_MUTE'
};

const States = {
  NOT_STARTED: 'NOT_STARTED',
  MORNING_PENDING: 'MORNING_PENDING',
  WORK_HOURS: 'WORK_HOURS',
  LOGOFF_PENDING: 'LOGOFF_PENDING',
  EVENING_ACTIVE: 'EVENING_ACTIVE',
  BEDTIME: 'BEDTIME',
  SLEEP: 'SLEEP'
};

// Elements
const stateIndicator = document.getElementById('state-indicator');
const stateLabel = document.getElementById('state-label');
const morningIntention = document.getElementById('morning-intention');
const eveningTask = document.getElementById('evening-task');
const intentionRow = document.getElementById('intention-row');
const eveningRow = document.getElementById('evening-row');
const progressRow = document.getElementById('progress-row');
const progressFill = document.getElementById('progress-fill');
const progressText = document.getElementById('progress-text');
const muteToggle = document.getElementById('mute-toggle');
const muteIcon = document.getElementById('mute-icon');
const muteLabel = document.getElementById('mute-label');
const settingsButton = document.getElementById('settings-button');

// State display names
const stateDisplayNames = {
  [States.NOT_STARTED]: 'Getting started',
  [States.MORNING_PENDING]: 'Waiting for morning check-in',
  [States.WORK_HOURS]: 'Work hours',
  [States.LOGOFF_PENDING]: 'Time to log off',
  [States.EVENING_ACTIVE]: 'Evening mode',
  [States.BEDTIME]: 'Bedtime',
  [States.SLEEP]: 'Rest time'
};

// State CSS classes
const stateClasses = {
  [States.WORK_HOURS]: 'work',
  [States.LOGOFF_PENDING]: 'work',
  [States.EVENING_ACTIVE]: 'evening',
  [States.BEDTIME]: 'bedtime',
  [States.SLEEP]: 'sleep'
};

// Initialize popup
async function initialize() {
  try {
    const response = await chrome.runtime.sendMessage({ type: MessageTypes.GET_STATE });
    if (response) {
      updateUI(response);
    }
  } catch (error) {
    console.error('Failed to get state:', error);
    stateLabel.textContent = 'Unable to connect';
  }
}

// Update UI with current state
function updateUI(data) {
  const { state, today, settings } = data;

  // Update state indicator
  stateLabel.textContent = stateDisplayNames[state] || state;
  stateIndicator.className = `state-indicator ${stateClasses[state] || ''}`;

  // Update today's info
  if (today) {
    // Morning intention
    if (today.morningIntention) {
      morningIntention.textContent = truncate(today.morningIntention, 30);
      intentionRow.classList.remove('hidden');
    } else {
      intentionRow.classList.add('hidden');
    }

    // Evening task
    if (today.eveningTask) {
      eveningTask.textContent = truncate(today.eveningTask, 30);
      eveningRow.classList.remove('hidden');
    } else {
      eveningRow.classList.add('hidden');
    }

    // Progress
    if (today.microActions && today.microActions.length > 0) {
      const completed = today.microActions.filter(a => a.done).length;
      const total = today.microActions.length;
      const percent = Math.round((completed / total) * 100);

      progressFill.style.width = `${percent}%`;
      progressText.textContent = `${completed}/${total}`;
      progressRow.classList.remove('hidden');
    } else {
      progressRow.classList.add('hidden');
    }
  }

  // Update mute toggle
  if (settings) {
    updateMuteUI(settings.audioEnabled);
  }
}

// Update mute button UI
function updateMuteUI(audioEnabled) {
  if (audioEnabled) {
    muteIcon.textContent = '🔔';
    muteLabel.textContent = 'Sounds on';
    muteToggle.classList.remove('muted');
  } else {
    muteIcon.textContent = '🔕';
    muteLabel.textContent = 'Sounds off';
    muteToggle.classList.add('muted');
  }
}

// Truncate text
function truncate(text, maxLength) {
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength - 1) + '…';
}

// Event listeners
muteToggle.addEventListener('click', async () => {
  try {
    const response = await chrome.runtime.sendMessage({ type: MessageTypes.TOGGLE_MUTE });
    if (response) {
      updateMuteUI(response.audioEnabled);
    }
  } catch (error) {
    console.error('Failed to toggle mute:', error);
  }
});

settingsButton.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

// Initialize
initialize();
