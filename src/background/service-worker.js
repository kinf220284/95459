import { MessageTypes, States } from '../shared/constants.js';
import { createMessageListener, sendToActiveTab } from '../shared/messaging.js';
import { storageManager } from './storage-manager.js';
import { stateMachine } from './state-machine.js';
import { alarmManager } from './alarm-manager.js';
import { setDevTimeOverride, setDevDateOverride, clearDevOverrides, getTimeBlock } from '../shared/time-utils.js';

/**
 * Service worker - main background entry point
 */

// Initialize on install
chrome.runtime.onInstalled.addListener(async (details) => {
  console.log('95459 installed:', details.reason);

  if (details.reason === 'install') {
    // First time install
    await initialize(true);
  } else if (details.reason === 'update') {
    // Extension updated
    await initialize(false);
  }
});

// Initialize on startup
chrome.runtime.onStartup.addListener(async () => {
  console.log('95459 starting up');
  await initialize(false);
});

// Also initialize when service worker starts (handles wake-up)
initialize(false);

/**
 * Re-inject content scripts into existing tabs after extension reload
 * This fixes the "orphaned content script" problem where old scripts
 * can't communicate with the new service worker
 */
async function reinjectContentScripts() {
  try {
    const tabs = await chrome.tabs.query({});
    const httpTabs = tabs.filter(tab => tab.url?.startsWith('http'));

    console.log(`Re-injecting content scripts into ${httpTabs.length} tabs`);

    for (const tab of httpTabs) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['src/content/content-script.js']
        });
        console.log(`Injected content script into tab ${tab.id}: ${tab.url}`);
      } catch (error) {
        // Tab might not allow script injection (e.g., chrome:// pages that slipped through)
        // Silently ignore
      }
    }
  } catch (error) {
    console.error('Error re-injecting content scripts:', error);
  }
}

/**
 * Initialize extension
 */
async function initialize(isFirstRun) {
  try {
    // Re-inject content scripts into existing tabs (fixes orphaned scripts after reload)
    await reinjectContentScripts();

    // Restore any dev time overrides first (before other time-dependent operations)
    await storageManager.restoreDevOverrides();

    // Initialize storage
    await storageManager.initialize();

    // Initialize state machine
    let currentState = await stateMachine.initialize();
    console.log('Initial state:', currentState);

    // Check if first run - start fresh
    if (isFirstRun) {
      currentState = States.NOT_STARTED;
      await stateMachine.forceState(States.NOT_STARTED);
    }

    // Initialize alarms
    await alarmManager.initialize();

    // If NOT_STARTED, transition to appropriate initial state
    if (currentState === States.NOT_STARTED) {
      const isRestDayToday = await stateMachine.isRestDayMode();
      if (isRestDayToday) {
        // Start from current time block (no traceback)
        const restState = stateMachine.getRestDayStateForTimeBlock();
        await stateMachine.transition(restState);
      } else {
        await stateMachine.transition(States.MORNING_PENDING);
      }
    } else if (currentState === States.MORNING_PENDING) {
      // Already in MORNING_PENDING (e.g., day reset detected) - trigger overlay broadcast
      console.log('Triggering MORNING_PENDING overlay');
      await stateMachine.onStateEnter(States.MORNING_PENDING);
    } else if ([States.REST_MORNING_PENDING, States.REST_AFTERNOON_PENDING, States.REST_EVENING_PENDING].includes(currentState)) {
      // Rest day pending state - trigger overlay
      console.log('Triggering rest day overlay for state:', currentState);
      await stateMachine.onStateEnter(currentState);
    } else {
      console.log('No overlay trigger needed for state:', currentState);
    }

    console.log('95459 initialized successfully');
  } catch (error) {
    console.error('Failed to initialize:', error);
  }
}

// Handle alarms
chrome.alarms.onAlarm.addListener((alarm) => {
  alarmManager.handleAlarm(alarm);
});

// Handle messages from content scripts and popup
chrome.runtime.onMessage.addListener(
  createMessageListener({
    [MessageTypes.GET_STATE]: async () => {
      return {
        state: stateMachine.getState(),
        today: await storageManager.getToday(),
        settings: await storageManager.getSettings()
      };
    },

    [MessageTypes.GET_TODAY_DATA]: async () => {
      return await storageManager.getToday();
    },

    [MessageTypes.SET_MORNING_INTENTION]: async (message) => {
      const success = await stateMachine.setMorningIntention(message.intention, message.microActions || []);
      if (success) {
        const settings = await storageManager.getSettings();
        await alarmManager.setupAlarmsForState(States.WORK_HOURS, settings);
      }
      return { success };
    },

    SET_REST_DAY_INTENTION: async (message) => {
      const timeBlock = message.timeBlock || getTimeBlock();
      const success = await stateMachine.setRestDayIntention(
        message.intention,
        message.microActions || [],
        timeBlock
      );
      if (success) {
        const settings = await storageManager.getSettings();
        await alarmManager.setupAlarmsForState(States.REST_ACTIVE, settings);
      }
      return { success, timeBlock };
    },

    [MessageTypes.COMPLETE_LOGOFF]: async (message) => {
      const success = await stateMachine.completeLogoff(
        message.eveningTask,
        message.microActions
      );
      if (success) {
        const settings = await storageManager.getSettings();
        await alarmManager.setupAlarmsForState(States.EVENING_ACTIVE, settings);
      }
      return { success };
    },

    [MessageTypes.DISMISS_PROMPT]: async () => {
      return await stateMachine.dismissPrompt();
    },

    [MessageTypes.COMPLETE_MICRO_ACTION]: async (message) => {
      const today = await storageManager.getToday();
      const microActions = [...today.microActions];

      if (message.index >= 0 && message.index < microActions.length) {
        microActions[message.index].done = message.done;
        await storageManager.updateToday({ microActions });
      }

      return { success: true, microActions };
    },

    [MessageTypes.ACKNOWLEDGE_BEDTIME]: async () => {
      const success = await stateMachine.acknowledgeBedtime();
      return { success };
    },

    [MessageTypes.TOGGLE_MUTE]: async () => {
      const settings = await storageManager.getSettings();
      const newAudioEnabled = !settings.audioEnabled;
      await storageManager.updateSettings({ audioEnabled: newAudioEnabled });
      return { audioEnabled: newAudioEnabled };
    },

    [MessageTypes.UPDATE_BUBBLE_POSITION]: async (message) => {
      await storageManager.saveBubblePosition(message.position);
      return { success: true };
    },

    // Dev/testing message handlers
    [MessageTypes.SET_DEV_TIME]: async (message) => {
      const { time, date } = message;
      if (time) setDevTimeOverride(time);
      if (date) setDevDateOverride(date);
      await storageManager.setDevSettings({ timeOverride: time, dateOverride: date });

      // Re-initialize state machine with new time context
      await stateMachine.initialize();
      await alarmManager.initialize();

      return {
        success: true,
        state: stateMachine.getState(),
        devSettings: { timeOverride: time, dateOverride: date }
      };
    },

    [MessageTypes.CLEAR_DEV_TIME]: async () => {
      clearDevOverrides();
      await storageManager.setDevSettings({ timeOverride: null, dateOverride: null });

      // Re-initialize with real time
      await stateMachine.initialize();
      await alarmManager.initialize();

      return {
        success: true,
        state: stateMachine.getState()
      };
    },

    [MessageTypes.GET_DEV_SETTINGS]: async () => {
      return await storageManager.getDevSettings();
    },

    [MessageTypes.FORCE_STATE]: async (message) => {
      const success = await stateMachine.forceState(message.state);
      if (success) {
        const settings = await storageManager.getSettings();
        await alarmManager.setupAlarmsForState(message.state, settings);
      }
      return { success, state: stateMachine.getState() };
    }
  })
);

// Handle tab updates - check if we need to show overlays
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url?.startsWith('http')) {
    const state = stateMachine.getState();
    const isFirstRun = await storageManager.checkFirstRun();

    console.log('Tab updated, sending state:', state, 'to tab:', tabId);

    // Send current state to new tab
    try {
      await chrome.tabs.sendMessage(tabId, {
        type: MessageTypes.STATE_CHANGED,
        newState: state,
        isFirstRun
      });
    } catch (error) {
      // Content script might not be ready yet, ignore
    }
  }
});

// Handle tab activation - show overlay on newly focused tab if needed
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (!tab.url?.startsWith('http')) return;

    const state = stateMachine.getState();
    const pendingStates = [
      States.MORNING_PENDING,
      States.LOGOFF_PENDING,
      States.REST_MORNING_PENDING,
      States.REST_AFTERNOON_PENDING,
      States.REST_EVENING_PENDING
    ];

    if (pendingStates.includes(state)) {
      console.log('Tab activated, sending state:', state, 'to tab:', activeInfo.tabId);
      await chrome.tabs.sendMessage(activeInfo.tabId, {
        type: MessageTypes.STATE_CHANGED,
        newState: state
      });
    }
  } catch (error) {
    // Tab might not have content script, ignore
  }
});
