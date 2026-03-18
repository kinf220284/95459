import { AlarmNames, States, MessageTypes, OverlayTypes, Timing } from '../shared/constants.js';
import { storageManager } from './storage-manager.js';
import { stateMachine } from './state-machine.js';
import { getMillisecondsUntil, getMillisecondsUntilMidnight, getTimeBlock } from '../shared/time-utils.js';
import { broadcastToTabs, sendToActiveTab } from '../shared/messaging.js';

/**
 * Alarm manager for scheduling time-based events
 */
class AlarmManager {
  /**
   * Initialize alarms based on current state and settings
   */
  async initialize() {
    // Clear all existing alarms
    await chrome.alarms.clearAll();

    const settings = await storageManager.getSettings();
    const state = stateMachine.getState();

    // Set up alarms based on current state
    await this.setupAlarmsForState(state, settings);

    // Always set midnight reset alarm
    await this.setMidnightAlarm();
  }

  /**
   * Set up alarms appropriate for the current state
   */
  async setupAlarmsForState(state, settings) {
    switch (state) {
      case States.WORK_HOURS:
        await this.setLogoffAlarm(settings.logoffTime);
        break;

      case States.LOGOFF_PENDING:
        // No automatic alarms, waiting for user action
        break;

      case States.EVENING_ACTIVE:
        await this.setBedtimeAlarm(settings.bedtime);
        await this.startEveningPrompts();
        break;

      case States.BEDTIME:
        // Bedtime PiP should already be showing
        break;

      case States.SLEEP:
        // No alarms during sleep, will transition on next initialize
        break;

      // Rest day states
      case States.REST_MORNING_PENDING:
      case States.REST_ACTIVE:
        // Set alarms for time block transitions
        await this.setRestDayAlarms(settings);
        break;

      case States.REST_AFTERNOON_PENDING:
        // Set evening alarm only
        await this.setRestEveningAlarm();
        await this.setBedtimeAlarm(settings.bedtime);
        break;

      case States.REST_EVENING_PENDING:
        // Just bedtime
        await this.setBedtimeAlarm(settings.bedtime);
        break;
    }
  }

  /**
   * Set alarm for log-off time
   */
  async setLogoffAlarm(logoffTime) {
    const delayMs = getMillisecondsUntil(logoffTime);

    if (delayMs > 0) {
      await chrome.alarms.create(AlarmNames.LOGOFF_TIME, {
        when: Date.now() + delayMs
      });
      console.log(`Logoff alarm set for ${logoffTime} (${Math.round(delayMs / 60000)} min)`);
    }
  }

  /**
   * Set alarm for bedtime
   */
  async setBedtimeAlarm(bedtime) {
    const delayMs = getMillisecondsUntil(bedtime);

    if (delayMs > 0) {
      await chrome.alarms.create(AlarmNames.BEDTIME, {
        when: Date.now() + delayMs
      });
      console.log(`Bedtime alarm set for ${bedtime} (${Math.round(delayMs / 60000)} min)`);
    }
  }

  /**
   * Set rest day time block alarms (12pm for afternoon, 5pm for evening)
   */
  async setRestDayAlarms(settings) {
    const currentBlock = getTimeBlock();

    // Set afternoon alarm (12pm) if we're in morning
    if (currentBlock === 'morning') {
      await this.setRestAfternoonAlarm();
    }

    // Set evening alarm (5pm) if we're in morning or afternoon
    if (currentBlock === 'morning' || currentBlock === 'afternoon') {
      await this.setRestEveningAlarm();
    }

    // Always set bedtime
    await this.setBedtimeAlarm(settings.bedtime);
  }

  /**
   * Set alarm for rest day afternoon transition (12pm)
   */
  async setRestAfternoonAlarm() {
    const delayMs = getMillisecondsUntil('12:00');

    if (delayMs > 0) {
      await chrome.alarms.create(AlarmNames.REST_AFTERNOON, {
        when: Date.now() + delayMs
      });
      console.log(`Rest afternoon alarm set for 12:00 (${Math.round(delayMs / 60000)} min)`);
    }
  }

  /**
   * Set alarm for rest day evening transition (5pm)
   */
  async setRestEveningAlarm() {
    const delayMs = getMillisecondsUntil('17:00');

    if (delayMs > 0) {
      await chrome.alarms.create(AlarmNames.REST_EVENING, {
        when: Date.now() + delayMs
      });
      console.log(`Rest evening alarm set for 17:00 (${Math.round(delayMs / 60000)} min)`);
    }
  }

  /**
   * Set midnight reset alarm
   */
  async setMidnightAlarm() {
    const delayMs = getMillisecondsUntilMidnight();

    await chrome.alarms.create(AlarmNames.MIDNIGHT_RESET, {
      when: Date.now() + delayMs
    });
    console.log(`Midnight alarm set (${Math.round(delayMs / 60000)} min)`);
  }

  /**
   * Start recurring evening prompt alarms
   */
  async startEveningPrompts() {
    await chrome.alarms.create(AlarmNames.EVENING_PROMPT, {
      delayInMinutes: Timing.EVENING_PROMPT_INTERVAL_MINUTES,
      periodInMinutes: Timing.EVENING_PROMPT_INTERVAL_MINUTES
    });
    console.log(`Evening prompts started (every ${Timing.EVENING_PROMPT_INTERVAL_MINUTES} min)`);
  }

  /**
   * Stop evening prompt alarms
   */
  async stopEveningPrompts() {
    await chrome.alarms.clear(AlarmNames.EVENING_PROMPT);
  }

  /**
   * Handle alarm fired
   */
  async handleAlarm(alarm) {
    console.log(`Alarm fired: ${alarm.name}`);

    switch (alarm.name) {
      case AlarmNames.LOGOFF_TIME:
        await this.handleLogoffTime();
        break;

      case AlarmNames.BEDTIME:
        await this.handleBedtime();
        break;

      case AlarmNames.MIDNIGHT_RESET:
        await this.handleMidnightReset();
        break;

      case AlarmNames.EVENING_PROMPT:
        await this.handleEveningPrompt();
        break;

      case AlarmNames.REST_AFTERNOON:
        await this.handleRestAfternoon();
        break;

      case AlarmNames.REST_EVENING:
        await this.handleRestEvening();
        break;
    }
  }

  /**
   * Handle log-off time reached
   */
  async handleLogoffTime() {
    const state = stateMachine.getState();

    if (state === States.WORK_HOURS) {
      await stateMachine.transition(States.LOGOFF_PENDING);
    }
  }

  /**
   * Handle bedtime reached
   */
  async handleBedtime() {
    const state = stateMachine.getState();

    // Handle work day evening
    if (state === States.EVENING_ACTIVE) {
      await this.stopEveningPrompts();
      await stateMachine.transition(States.BEDTIME);

      // Trigger bedtime PiP on active tab
      await sendToActiveTab(MessageTypes.SHOW_OVERLAY, {
        overlayType: OverlayTypes.BEDTIME_PIP
      });
      await broadcastToTabs(MessageTypes.SHOW_OVERLAY, {
        overlayType: OverlayTypes.BEDTIME_PIP
      });
    }

    // Handle rest day states
    if (state === States.REST_ACTIVE || state === States.REST_EVENING_PENDING) {
      await stateMachine.forceState(States.BEDTIME);

      await sendToActiveTab(MessageTypes.SHOW_OVERLAY, {
        overlayType: OverlayTypes.BEDTIME_PIP
      });
      await broadcastToTabs(MessageTypes.SHOW_OVERLAY, {
        overlayType: OverlayTypes.BEDTIME_PIP
      });
    }
  }

  /**
   * Handle midnight reset
   */
  async handleMidnightReset() {
    const state = stateMachine.getState();

    if (state === States.BEDTIME) {
      await stateMachine.transition(States.SLEEP);
    }

    // Set up next midnight alarm
    await this.setMidnightAlarm();
  }

  /**
   * Handle evening prompt
   */
  async handleEveningPrompt() {
    const state = stateMachine.getState();
    const today = await storageManager.getToday();

    if (state !== States.EVENING_ACTIVE) {
      await this.stopEveningPrompts();
      return;
    }

    // Check if tired brain should be triggered
    if (today.dismissCount >= Timing.TIRED_BRAIN_THRESHOLD && !today.tiredBrainTriggered) {
      await broadcastToTabs(MessageTypes.SHOW_OVERLAY, {
        overlayType: OverlayTypes.TIRED_BRAIN
      });
      await storageManager.updateToday({ tiredBrainTriggered: true });
    } else {
      await broadcastToTabs(MessageTypes.SHOW_OVERLAY, {
        overlayType: OverlayTypes.EVENING_PROMPT
      });
    }
  }

  /**
   * Handle rest day afternoon time block (12pm)
   */
  async handleRestAfternoon() {
    const state = stateMachine.getState();
    const today = await storageManager.getToday();

    // Only transition if we're in REST_ACTIVE and haven't set afternoon intention
    if (state === States.REST_ACTIVE && !today.restAfternoonIntention) {
      await stateMachine.forceState(States.REST_AFTERNOON_PENDING);
      await sendToActiveTab(MessageTypes.SHOW_OVERLAY, {
        overlayType: OverlayTypes.REST_AFTERNOON
      });
      await broadcastToTabs(MessageTypes.SHOW_OVERLAY, {
        overlayType: OverlayTypes.REST_AFTERNOON
      });
    }
  }

  /**
   * Handle rest day evening time block (5pm)
   */
  async handleRestEvening() {
    const state = stateMachine.getState();
    const today = await storageManager.getToday();

    // Only transition if we're in REST_ACTIVE and haven't set evening intention
    if (state === States.REST_ACTIVE && !today.restEveningIntention) {
      await stateMachine.forceState(States.REST_EVENING_PENDING);
      await sendToActiveTab(MessageTypes.SHOW_OVERLAY, {
        overlayType: OverlayTypes.REST_EVENING
      });
      await broadcastToTabs(MessageTypes.SHOW_OVERLAY, {
        overlayType: OverlayTypes.REST_EVENING
      });
    }
  }

  /**
   * Reschedule alarms after settings change
   */
  async onSettingsChanged(newSettings) {
    const state = stateMachine.getState();
    await this.setupAlarmsForState(state, newSettings);
  }
}

export const alarmManager = new AlarmManager();
