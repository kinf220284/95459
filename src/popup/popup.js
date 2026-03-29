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
  SLEEP: 'SLEEP',
  // Rest day states
  REST_MORNING_PENDING: 'REST_MORNING_PENDING',
  REST_AFTERNOON_PENDING: 'REST_AFTERNOON_PENDING',
  REST_EVENING_PENDING: 'REST_EVENING_PENDING',
  REST_ACTIVE: 'REST_ACTIVE'
};

// Elements
const stateIndicator = document.getElementById('state-indicator');
const stateLabel = document.getElementById('state-label');
const eveningTask = document.getElementById('evening-task');
const eveningRow = document.getElementById('evening-row');
const goalLabelText = document.getElementById('goal-label-text');
const progressRow = document.getElementById('progress-row');
const progressFill = document.getElementById('progress-fill');
const progressText = document.getElementById('progress-text');
const lockIcon = document.getElementById('lock-icon');
const muteToggle = document.getElementById('mute-toggle');
const muteIcon = document.getElementById('mute-icon');
const muteLabel = document.getElementById('mute-label');
const settingsButton = document.getElementById('settings-button');

// State display names
const stateDisplayNames = {
  [States.NOT_STARTED]: 'Getting started',
  [States.MORNING_PENDING]: 'Set your evening goal',
  [States.WORK_HOURS]: 'Work hours',
  [States.LOGOFF_PENDING]: 'Time to log off',
  [States.EVENING_ACTIVE]: 'Evening mode',
  [States.BEDTIME]: 'Bedtime',
  [States.SLEEP]: 'Rest time',
  // Rest day states
  [States.REST_MORNING_PENDING]: 'Set your morning intention',
  [States.REST_AFTERNOON_PENDING]: 'Set your afternoon intention',
  [States.REST_EVENING_PENDING]: 'Set your evening intention',
  [States.REST_ACTIVE]: 'Rest day active'
};

// State CSS classes
const stateClasses = {
  [States.WORK_HOURS]: 'work',
  [States.LOGOFF_PENDING]: 'work',
  [States.EVENING_ACTIVE]: 'evening',
  [States.BEDTIME]: 'bedtime',
  [States.SLEEP]: 'sleep',
  // Rest day states (use 'rest' class for green styling)
  [States.REST_MORNING_PENDING]: 'rest',
  [States.REST_AFTERNOON_PENDING]: 'rest',
  [States.REST_EVENING_PENDING]: 'rest',
  [States.REST_ACTIVE]: 'rest'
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
  const { state, today, settings, isGoalLocked } = data;

  // Update state indicator
  stateLabel.textContent = stateDisplayNames[state] || state;
  stateIndicator.className = `state-indicator ${stateClasses[state] || ''}`;

  // Update today's info
  if (today) {
    // Determine the current goal (work day vs rest day)
    const isRestDay = state.startsWith('REST_');
    let currentGoal = null;
    let goalLabel = 'Evening goal:';

    if (isRestDay) {
      // Show the most recent rest day intention
      if (today.restEveningIntention) {
        currentGoal = today.restEveningIntention;
        goalLabel = 'Rest goal:';
      } else if (today.restAfternoonIntention) {
        currentGoal = today.restAfternoonIntention;
        goalLabel = 'Rest goal:';
      } else if (today.restMorningIntention) {
        currentGoal = today.restMorningIntention;
        goalLabel = 'Rest goal:';
      }
    } else {
      currentGoal = today.eveningTask;
    }

    if (currentGoal) {
      eveningTask.textContent = truncate(currentGoal, 35);
      // Update label text
      if (goalLabelText) {
        goalLabelText.textContent = goalLabel;
      }
      eveningRow.classList.remove('hidden');

      // Show lock icon if goal is locked (only for work days)
      if (isGoalLocked && lockIcon && !isRestDay) {
        lockIcon.classList.remove('hidden');
      } else if (lockIcon) {
        lockIcon.classList.add('hidden');
      }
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
  return text.substring(0, maxLength - 1) + '...';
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
