import { MessageTypes, States, OverlayTypes } from '../shared/constants.js';
import { createMessageListener, sendToActiveTab, sendToTab } from '../shared/messaging.js';
import { storageManager } from './storage-manager.js';
import { stateMachine } from './state-machine.js';
import { alarmManager } from './alarm-manager.js';
import { setDevTimeOverride, setDevDateOverride, clearDevOverrides, getTimeBlock, isGoalLocked } from '../shared/time-utils.js';

// Track last active tab for overlay switching
let lastActiveTabId = null;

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
      const settings = await storageManager.getSettings();
      return {
        state: stateMachine.getState(),
        today: await storageManager.getToday(),
        settings,
        isGoalLocked: isGoalLocked(settings.logoffTime),
        bubblePosition: await storageManager.getBubblePosition()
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

    [MessageTypes.SET_EVENING_TASK]: async (message) => {
      const currentState = stateMachine.getState();
      const settings = await storageManager.getSettings();

      // Handle setting evening task from morning check-in
      if (currentState === States.MORNING_PENDING) {
        const success = await stateMachine.setEveningTaskFromMorning(
          message.eveningTask,
          message.microActions || []
        );
        if (success) {
          await alarmManager.setupAlarmsForState(States.WORK_HOURS, settings);
        }
        return { success };
      }

      // Handle editing evening task during WORK_HOURS (before lock time)
      if (currentState === States.WORK_HOURS) {
        // Check if goal is locked
        if (isGoalLocked(settings.logoffTime)) {
          return {
            success: false,
            error: 'Goal is locked - commit to what you set this morning',
            locked: true
          };
        }

        // Allow edit before lock time
        await storageManager.updateToday({
          eveningTask: message.eveningTask,
          microActions: (message.microActions || []).map(text => ({ text, done: false }))
        });
        return { success: true };
      }

      return { success: false, error: 'Invalid state for setting evening task' };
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
      // Evening task already set in morning - just complete the ritual
      const success = await stateMachine.completeLogoff();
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

// Map states to their overlay types for tab switching
function getOverlayTypeForState(state) {
  const stateToOverlay = {
    [States.MORNING_PENDING]: OverlayTypes.MORNING_CHECKIN,
    [States.LOGOFF_PENDING]: OverlayTypes.LOGOFF_RITUAL,
    [States.BEDTIME]: OverlayTypes.BEDTIME_PIP,
    [States.REST_MORNING_PENDING]: OverlayTypes.REST_MORNING,
    [States.REST_AFTERNOON_PENDING]: OverlayTypes.REST_AFTERNOON,
    [States.REST_EVENING_PENDING]: OverlayTypes.REST_EVENING
  };
  return stateToOverlay[state] || null;
}

// Handle tab activation - show overlay on newly focused tab, hide on previous
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const previousTabId = lastActiveTabId;
  lastActiveTabId = activeInfo.tabId;

  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (!tab.url?.startsWith('http')) return;

    const state = stateMachine.getState();
    const overlayType = getOverlayTypeForState(state);

    // If we're in a pending state, handle overlay switching
    if (overlayType) {
      // Hide overlay on previous tab (if different)
      if (previousTabId && previousTabId !== activeInfo.tabId) {
        console.log('Hiding overlay on previous tab:', previousTabId);
        await sendToTab(previousTabId, MessageTypes.HIDE_OVERLAY, {}).catch(() => {});
      }

      // Show overlay on new tab
      console.log('Showing overlay on new tab:', activeInfo.tabId, 'state:', state);
      await sendToTab(activeInfo.tabId, MessageTypes.SHOW_OVERLAY, {
        overlayType: overlayType
      });
    }
  } catch (error) {
    // Tab might not have content script, ignore
  }
});
