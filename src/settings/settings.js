/**
 * Settings page script
 * Note: Using inline constants since settings page loads via HTML
 */

// Storage keys
const StorageKeys = {
  SETTINGS: 'settings',
  HISTORY: 'history',
  DEV_SETTINGS: 'devSettings'
};

// Message types
const MessageTypes = {
  GET_STATE: 'GET_STATE',
  SET_DEV_TIME: 'SET_DEV_TIME',
  CLEAR_DEV_TIME: 'CLEAR_DEV_TIME',
  GET_DEV_SETTINGS: 'GET_DEV_SETTINGS',
  FORCE_STATE: 'FORCE_STATE'
};

// Elements
const logoffTimeInput = document.getElementById('logoff-time');
const bedtimeInput = document.getElementById('bedtime');
const audioEnabledInput = document.getElementById('audio-enabled');
const volumeInput = document.getElementById('volume');
const volumeValue = document.getElementById('volume-value');
const volumeSetting = document.getElementById('volume-setting');
const weekendModeInput = document.getElementById('weekend-mode');
const restDaysSetting = document.getElementById('rest-days-setting');
const restDaysCheckboxes = document.querySelectorAll('.rest-days-picker input[type="checkbox"]');
const historyContainer = document.getElementById('history-container');
const saveButton = document.getElementById('save-button');
const saveStatus = document.getElementById('save-status');

// Dev tools elements
const devToolsSection = document.getElementById('dev-tools');
const devCurrentState = document.getElementById('dev-current-state');
const devDateInput = document.getElementById('dev-date');
const devTimeInput = document.getElementById('dev-time');
const devApplyButton = document.getElementById('dev-apply');
const devClearButton = document.getElementById('dev-clear');
const devForceStateSelect = document.getElementById('dev-force-state');
const devForceButton = document.getElementById('dev-force');
const devResetButton = document.getElementById('dev-reset');
const devStatus = document.getElementById('dev-status');

let currentSettings = null;
let devToolsVisible = false;

// Initialize settings page
async function initialize() {
  try {
    // Load current settings
    const data = await chrome.storage.local.get([StorageKeys.SETTINGS, StorageKeys.HISTORY]);
    currentSettings = data[StorageKeys.SETTINGS] || {};

    // Populate form
    logoffTimeInput.value = currentSettings.logoffTime || '18:30';
    bedtimeInput.value = currentSettings.bedtime || '22:30';
    audioEnabledInput.checked = currentSettings.audioEnabled !== false;
    volumeInput.value = Math.round((currentSettings.volume || 0.7) * 100);
    weekendModeInput.checked = currentSettings.weekendModeEnabled !== false;
    updateVolumeDisplay();
    updateVolumeVisibility();
    updateRestDaysVisibility();

    // Set rest days checkboxes
    const restDays = currentSettings.restDays || [0, 6]; // Default: Sunday, Saturday
    restDaysCheckboxes.forEach(checkbox => {
      const day = parseInt(checkbox.dataset.day);
      checkbox.checked = restDays.includes(day);
    });

    // Load history
    const history = data[StorageKeys.HISTORY] || [];
    renderHistory(history);

    // Initialize dev tools
    await initializeDevTools();

  } catch (error) {
    console.error('Failed to load settings:', error);
  }
}

// Initialize dev tools
async function initializeDevTools() {
  try {
    // Get current state
    const response = await chrome.runtime.sendMessage({ type: MessageTypes.GET_STATE });
    if (response) {
      devCurrentState.textContent = formatStateName(response.state);
    }

    // Get dev settings
    const devSettings = await chrome.runtime.sendMessage({ type: MessageTypes.GET_DEV_SETTINGS });
    if (devSettings) {
      if (devSettings.dateOverride) {
        devDateInput.value = devSettings.dateOverride;
      }
      if (devSettings.timeOverride) {
        // Extract time from ISO string
        const time = new Date(devSettings.timeOverride);
        devTimeInput.value = `${time.getHours().toString().padStart(2, '0')}:${time.getMinutes().toString().padStart(2, '0')}`;
      }
    }
  } catch (error) {
    console.error('Failed to initialize dev tools:', error);
  }
}

// Format state name for display
function formatStateName(state) {
  const names = {
    'NOT_STARTED': 'Not Started',
    'MORNING_PENDING': 'Morning Check-in',
    'WORK_HOURS': 'Work Hours',
    'LOGOFF_PENDING': 'Log-off Ritual',
    'EVENING_ACTIVE': 'Evening Active',
    'BEDTIME': 'Bedtime',
    'SLEEP': 'Sleep',
    // Rest day states
    'REST_MORNING_PENDING': 'Rest Morning',
    'REST_AFTERNOON_PENDING': 'Rest Afternoon',
    'REST_EVENING_PENDING': 'Rest Evening',
    'REST_ACTIVE': 'Rest Active'
  };
  return names[state] || state;
}

// Toggle dev tools visibility
function toggleDevTools() {
  devToolsVisible = !devToolsVisible;
  devToolsSection.style.display = devToolsVisible ? 'block' : 'none';
  if (devToolsVisible) {
    initializeDevTools();
  }
}

// Show dev status message
function showDevStatus(message, isError = false) {
  devStatus.textContent = message;
  devStatus.className = `dev-status ${isError ? 'error' : 'success'}`;
  setTimeout(() => {
    devStatus.className = 'dev-status';
  }, 3000);
}

// Update volume display
function updateVolumeDisplay() {
  volumeValue.textContent = `${volumeInput.value}%`;
}

// Update volume setting visibility
function updateVolumeVisibility() {
  volumeSetting.style.opacity = audioEnabledInput.checked ? '1' : '0.5';
  volumeInput.disabled = !audioEnabledInput.checked;
}

// Update rest days setting visibility
function updateRestDaysVisibility() {
  restDaysSetting.style.opacity = weekendModeInput.checked ? '1' : '0.5';
  restDaysCheckboxes.forEach(cb => cb.disabled = !weekendModeInput.checked);
}

// Render history
function renderHistory(history) {
  if (!history || history.length === 0) {
    historyContainer.innerHTML = '<p class="empty-history">No history yet. Start using 95459 to build your evening track record.</p>';
    return;
  }

  const html = history.slice(0, 14).map(day => {
    const date = formatDate(day.date);
    return `
      <div class="history-item">
        <div class="history-date">${date}</div>
        ${day.morningIntention ? `<div class="history-intention">☀️ ${escapeHtml(day.morningIntention)}</div>` : ''}
        ${day.eveningTask ? `<div class="history-task">🌙 ${escapeHtml(day.eveningTask)}</div>` : ''}
      </div>
    `;
  }).join('');

  historyContainer.innerHTML = html;
}

// Format date for display
function formatDate(dateStr) {
  const date = new Date(dateStr);
  const options = { weekday: 'short', month: 'short', day: 'numeric' };
  return date.toLocaleDateString('en-US', options);
}

// Escape HTML
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Save settings
async function saveSettings() {
  try {
    // Collect selected rest days
    const restDays = [];
    restDaysCheckboxes.forEach(checkbox => {
      if (checkbox.checked) {
        restDays.push(parseInt(checkbox.dataset.day));
      }
    });

    const newSettings = {
      logoffTime: logoffTimeInput.value,
      bedtime: bedtimeInput.value,
      audioEnabled: audioEnabledInput.checked,
      volume: volumeInput.value / 100,
      weekendModeEnabled: weekendModeInput.checked,
      restDays: restDays.length > 0 ? restDays : [0, 6] // Default if none selected
    };

    await chrome.storage.local.set({ [StorageKeys.SETTINGS]: newSettings });

    // Notify background to update alarms
    try {
      await chrome.runtime.sendMessage({
        type: 'SETTINGS_CHANGED',
        settings: newSettings
      });
    } catch (e) {
      // Background might not have handler yet, that's ok
    }

    // Show success and close
    saveStatus.textContent = 'Settings saved!';
    saveStatus.style.color = '#7cc9a8';
    setTimeout(() => {
      window.close();
    }, 500);

  } catch (error) {
    console.error('Failed to save settings:', error);
    saveStatus.textContent = 'Failed to save';
    saveStatus.style.color = '#c98a7c';
  }
}

// Event listeners
volumeInput.addEventListener('input', updateVolumeDisplay);
audioEnabledInput.addEventListener('change', updateVolumeVisibility);
weekendModeInput.addEventListener('change', updateRestDaysVisibility);
saveButton.addEventListener('click', saveSettings);

// Dev tools event listeners
devApplyButton.addEventListener('click', async () => {
  const date = devDateInput.value || null;
  let time = null;

  if (devTimeInput.value) {
    // Create ISO string for the time override
    const [hours, minutes] = devTimeInput.value.split(':');
    const d = new Date();
    if (date) {
      const [year, month, day] = date.split('-');
      d.setFullYear(parseInt(year), parseInt(month) - 1, parseInt(day));
    }
    d.setHours(parseInt(hours), parseInt(minutes), 0, 0);
    time = d.toISOString();
  }

  try {
    const response = await chrome.runtime.sendMessage({
      type: MessageTypes.SET_DEV_TIME,
      time,
      date
    });
    if (response?.success) {
      devCurrentState.textContent = formatStateName(response.state);
      showDevStatus('Time override applied! State: ' + formatStateName(response.state));
    }
  } catch (error) {
    showDevStatus('Failed to apply override', true);
  }
});

devClearButton.addEventListener('click', async () => {
  devDateInput.value = '';
  devTimeInput.value = '';

  try {
    const response = await chrome.runtime.sendMessage({ type: MessageTypes.CLEAR_DEV_TIME });
    if (response?.success) {
      devCurrentState.textContent = formatStateName(response.state);
      showDevStatus('Override cleared! State: ' + formatStateName(response.state));
    }
  } catch (error) {
    showDevStatus('Failed to clear override', true);
  }
});

devForceButton.addEventListener('click', async () => {
  const state = devForceStateSelect.value;
  if (!state) {
    showDevStatus('Please select a state', true);
    return;
  }

  try {
    const response = await chrome.runtime.sendMessage({
      type: MessageTypes.FORCE_STATE,
      state
    });
    if (response?.success) {
      devCurrentState.textContent = formatStateName(response.state);
      showDevStatus('State forced to: ' + formatStateName(response.state));
    }
  } catch (error) {
    showDevStatus('Failed to force state', true);
  }
});

devResetButton.addEventListener('click', async () => {
  if (!confirm('This will clear ALL extension data including history. Continue?')) {
    return;
  }

  try {
    await chrome.storage.local.clear();
    showDevStatus('All data cleared! Reloading...');
    setTimeout(() => {
      chrome.runtime.reload();
    }, 1000);
  } catch (error) {
    showDevStatus('Failed to reset data', true);
  }
});

// Keyboard shortcut for dev tools (Ctrl+Shift+D or Cmd+Shift+D on Mac)
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
    e.preventDefault();
    toggleDevTools();
  }
});

// Dev tools toggle button
const devToolsToggleButton = document.getElementById('dev-tools-toggle');
devToolsToggleButton.addEventListener('click', () => {
  toggleDevTools();
  devToolsToggleButton.textContent = devToolsVisible ? 'Hide Dev Tools' : 'Show Dev Tools';
});

// Initialize
initialize();
