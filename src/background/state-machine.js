import { States, MessageTypes, OverlayTypes } from '../shared/constants.js';
import { storageManager } from './storage-manager.js';
import { broadcastToTabs, sendToActiveTab } from '../shared/messaging.js';
import { isPastTime, isAfterMidnight, isWeekend, isMorningTime, isRestDay, getTimeBlock } from '../shared/time-utils.js';

/**
 * State machine for managing extension states
 */
class StateMachine {
  constructor() {
    this.currentState = States.NOT_STARTED;
  }

  /**
   * Initialize state machine from storage
   */
  async initialize() {
    const savedState = await storageManager.getCurrentState();
    const today = await storageManager.getToday();
    const settings = await storageManager.getSettings();

    // Determine initial state based on saved data and time
    if (savedState) {
      this.currentState = await this.validateAndCorrectState(savedState, today, settings);
    } else {
      this.currentState = States.NOT_STARTED;
    }

    await this.saveState();
    return this.currentState;
  }

  /**
   * Validate saved state against current conditions and correct if needed
   */
  async validateAndCorrectState(savedState, today, settings) {
    // Check for day reset (also refreshes today data)
    const wasReset = await storageManager.checkAndResetDay();

    // Re-fetch today data after potential reset
    const currentToday = await storageManager.getToday();

    // Check if today is a rest day
    const restDays = settings.restDays || [0, 6];
    const isRestDayToday = settings.weekendModeEnabled && isRestDay(restDays);

    // Debug logging
    console.log('validateAndCorrectState:', {
      savedState,
      isAfterMidnight: isAfterMidnight(),
      weekendModeEnabled: settings.weekendModeEnabled,
      restDays,
      currentDay: new Date().getDay(),
      isRestDayToday
    });

    // SLEEP state should transition to check-in when it's no longer after midnight
    if (savedState === States.SLEEP && !isAfterMidnight()) {
      if (isRestDayToday) {
        const targetState = this.getRestDayStateForTimeBlock();
        console.log('Waking from SLEEP on rest day, starting from current time block:', targetState);
        return targetState;
      } else {
        console.log('Waking from SLEEP on work day, returning to MORNING_PENDING');
        return States.MORNING_PENDING;
      }
    }

    // If day was reset OR if we're in a "progressed" state but no evening task set today
    // this handles the case where state persisted from yesterday
    // Note: We now check eveningTask instead of morningIntention (goal set in morning)
    const workDayStates = [States.WORK_HOURS, States.LOGOFF_PENDING, States.EVENING_ACTIVE, States.BEDTIME];
    const restDayStates = [States.REST_MORNING_PENDING, States.REST_AFTERNOON_PENDING, States.REST_EVENING_PENDING, States.REST_ACTIVE];

    const needsCheckin = wasReset ||
      (!currentToday.eveningTask && !currentToday.restMorningIntention && !currentToday.restAfternoonIntention && !currentToday.restEveningIntention &&
       [...workDayStates, ...restDayStates].includes(savedState));

    if (needsCheckin && !isAfterMidnight()) {
      if (isRestDayToday) {
        // Rest day - start from current time block (no traceback)
        console.log('Day reset detected, starting rest day from current time block');
        return this.getRestDayStateForTimeBlock();
      } else {
        console.log('Day reset detected or stale state, returning to MORNING_PENDING');
        return States.MORNING_PENDING;
      }
    }

    // If after midnight, should be in SLEEP
    if (isAfterMidnight()) {
      if (savedState !== States.SLEEP && savedState !== States.NOT_STARTED) {
        return States.SLEEP;
      }
    }

    // Validate state based on data and time
    switch (savedState) {
      case States.WORK_HOURS:
        // Check if logoff time has passed
        if (isPastTime(settings.logoffTime)) {
          return States.LOGOFF_PENDING;
        }
        break;

      case States.EVENING_ACTIVE:
        // Check if bedtime has passed
        if (isPastTime(settings.bedtime)) {
          return States.BEDTIME;
        }
        break;

      case States.MORNING_PENDING:
        // If evening task was already set (in morning), move to work hours
        if (currentToday.eveningTask) {
          return States.WORK_HOURS;
        }
        break;

      // Rest day time block advancement
      case States.REST_MORNING_PENDING:
        if (currentToday.restMorningIntention) {
          return States.REST_ACTIVE;
        }
        // Check if we've moved past morning
        if (getTimeBlock() !== 'morning') {
          return this.getRestDayStateForTimeBlock();
        }
        break;

      case States.REST_AFTERNOON_PENDING:
        if (currentToday.restAfternoonIntention) {
          return States.REST_ACTIVE;
        }
        // Check if we've moved past afternoon
        if (getTimeBlock() === 'evening') {
          return States.REST_EVENING_PENDING;
        }
        break;

      case States.REST_ACTIVE:
        // Check if bedtime has passed
        if (isPastTime(settings.bedtime)) {
          return States.BEDTIME;
        }
        // Check if we should show the next time block's check-in
        const currentBlock = getTimeBlock();
        if (currentBlock === 'afternoon' && !currentToday.restAfternoonIntention) {
          return States.REST_AFTERNOON_PENDING;
        }
        if (currentBlock === 'evening' && !currentToday.restEveningIntention) {
          return States.REST_EVENING_PENDING;
        }
        break;
    }

    return savedState;
  }

  /**
   * Check if weekend mode applies (legacy - kept for compatibility)
   */
  async isWeekendMode() {
    const settings = await storageManager.getSettings();
    return settings.weekendModeEnabled && isWeekend();
  }

  /**
   * Check if today is a rest day
   */
  async isRestDayMode() {
    const settings = await storageManager.getSettings();
    return settings.weekendModeEnabled && isRestDay(settings.restDays);
  }

  /**
   * Get the appropriate rest day state based on current time block
   * No traceback - just start from wherever the user is now
   */
  getRestDayStateForTimeBlock() {
    const timeBlock = getTimeBlock();
    switch (timeBlock) {
      case 'morning': return States.REST_MORNING_PENDING;
      case 'afternoon': return States.REST_AFTERNOON_PENDING;
      case 'evening': return States.REST_EVENING_PENDING;
      default: return States.REST_MORNING_PENDING;
    }
  }

  /**
   * Get current state
   */
  getState() {
    return this.currentState;
  }

  /**
   * Save current state to storage
   */
  async saveState() {
    await storageManager.setCurrentState(this.currentState);
  }

  /**
   * Transition to a new state
   */
  async transition(newState) {
    const oldState = this.currentState;

    if (!this.isValidTransition(oldState, newState)) {
      console.warn(`Invalid transition: ${oldState} -> ${newState}`);
      return false;
    }

    this.currentState = newState;
    await this.saveState();

    console.log(`State transition: ${oldState} -> ${newState}`);

    // Broadcast state change to all tabs
    await broadcastToTabs(MessageTypes.STATE_CHANGED, {
      oldState,
      newState
    });

    // Trigger any state entry actions
    await this.onStateEnter(newState);

    return true;
  }

  /**
   * Check if a transition is valid
   */
  isValidTransition(from, to) {
    const validTransitions = {
      [States.NOT_STARTED]: [States.MORNING_PENDING, States.REST_MORNING_PENDING, States.REST_AFTERNOON_PENDING, States.REST_EVENING_PENDING],
      [States.MORNING_PENDING]: [States.WORK_HOURS],
      [States.WORK_HOURS]: [States.LOGOFF_PENDING],
      [States.LOGOFF_PENDING]: [States.EVENING_ACTIVE],
      [States.EVENING_ACTIVE]: [States.BEDTIME],
      [States.BEDTIME]: [States.SLEEP],
      [States.SLEEP]: [States.MORNING_PENDING, States.REST_MORNING_PENDING, States.REST_AFTERNOON_PENDING, States.REST_EVENING_PENDING],
      // Rest day transitions
      [States.REST_MORNING_PENDING]: [States.REST_ACTIVE, States.REST_AFTERNOON_PENDING],
      [States.REST_AFTERNOON_PENDING]: [States.REST_ACTIVE, States.REST_EVENING_PENDING],
      [States.REST_EVENING_PENDING]: [States.REST_ACTIVE, States.BEDTIME],
      [States.REST_ACTIVE]: [States.REST_AFTERNOON_PENDING, States.REST_EVENING_PENDING, States.BEDTIME]
    };

    return validTransitions[from]?.includes(to) ?? false;
  }

  /**
   * Handle actions when entering a state
   * Uses sendToActiveTab() to only show overlay on active tab (not all tabs)
   */
  async onStateEnter(state) {
    switch (state) {
      case States.MORNING_PENDING:
        // Show morning check-in overlay on active tab only
        await sendToActiveTab(MessageTypes.SHOW_OVERLAY, {
          overlayType: OverlayTypes.MORNING_CHECKIN
        });
        break;

      case States.LOGOFF_PENDING:
        // Show log-off ritual overlay on active tab only
        await sendToActiveTab(MessageTypes.SHOW_OVERLAY, {
          overlayType: OverlayTypes.LOGOFF_RITUAL
        });
        break;

      case States.EVENING_ACTIVE:
        // Start evening prompts timer
        // (Handled by alarm manager)
        break;

      case States.BEDTIME:
        // Trigger bedtime PiP on active tab only
        await sendToActiveTab(MessageTypes.SHOW_OVERLAY, {
          overlayType: OverlayTypes.BEDTIME_PIP
        });
        break;

      // Rest day states
      case States.REST_MORNING_PENDING:
        console.log('onStateEnter: REST_MORNING_PENDING - showing overlay');
        await sendToActiveTab(MessageTypes.SHOW_OVERLAY, {
          overlayType: OverlayTypes.REST_MORNING
        });
        break;

      case States.REST_AFTERNOON_PENDING:
        console.log('onStateEnter: REST_AFTERNOON_PENDING - showing overlay');
        await sendToActiveTab(MessageTypes.SHOW_OVERLAY, {
          overlayType: OverlayTypes.REST_AFTERNOON
        });
        break;

      case States.REST_EVENING_PENDING:
        console.log('onStateEnter: REST_EVENING_PENDING - showing overlay');
        await sendToActiveTab(MessageTypes.SHOW_OVERLAY, {
          overlayType: OverlayTypes.REST_EVENING
        });
        break;

      case States.REST_ACTIVE:
        // Similar to EVENING_ACTIVE - show floating bubble
        break;
    }
  }

  /**
   * Handle morning intention set (legacy - kept for compatibility)
   */
  async setMorningIntention(intention, microActions = []) {
    if (this.currentState !== States.MORNING_PENDING) {
      return false;
    }

    const updates = { morningIntention: intention };
    if (microActions.length > 0) {
      updates.microActions = microActions.map(text => ({ text, done: false }));
    }

    await storageManager.updateToday(updates);
    await this.transition(States.WORK_HOURS);
    return true;
  }

  /**
   * Handle evening task set from morning check-in (new flow)
   * Sets the evening goal in the morning, not at logoff
   */
  async setEveningTaskFromMorning(eveningTask, microActions = []) {
    if (this.currentState !== States.MORNING_PENDING) {
      return false;
    }

    const updates = {
      eveningTask,
      microActions: microActions.map(text => ({ text, done: false }))
    };

    await storageManager.updateToday(updates);
    await this.transition(States.WORK_HOURS);
    return true;
  }

  /**
   * Handle rest day intention set (for any time block)
   */
  async setRestDayIntention(intention, microActions = [], timeBlock = 'morning') {
    const validStates = [States.REST_MORNING_PENDING, States.REST_AFTERNOON_PENDING, States.REST_EVENING_PENDING];
    if (!validStates.includes(this.currentState)) {
      return false;
    }

    const updates = {
      [`rest${timeBlock.charAt(0).toUpperCase() + timeBlock.slice(1)}Intention`]: intention
    };
    if (microActions.length > 0) {
      updates.microActions = microActions.map(text => ({ text, done: false }));
    }

    await storageManager.updateToday(updates);
    await this.transition(States.REST_ACTIVE);
    return true;
  }

  /**
   * Handle log-off ritual completion
   * Note: Evening task is now set in the morning, not at logoff
   */
  async completeLogoff() {
    if (this.currentState !== States.LOGOFF_PENDING) {
      return false;
    }

    await storageManager.updateToday({
      logoffRitualCompleted: true,
      logoffTime: new Date().toISOString()
    });

    await this.transition(States.EVENING_ACTIVE);
    return true;
  }

  /**
   * Handle evening prompt dismiss
   */
  async dismissPrompt() {
    if (this.currentState !== States.EVENING_ACTIVE) {
      return { dismissed: false };
    }

    const count = await storageManager.incrementDismissCount();
    const today = await storageManager.getToday();

    return {
      dismissed: true,
      count,
      triggerTiredBrain: count >= 3 && !today.tiredBrainTriggered
    };
  }

  /**
   * Handle bedtime acknowledgment
   */
  async acknowledgeBedtime() {
    if (this.currentState !== States.BEDTIME) {
      return false;
    }

    await storageManager.updateToday({ bedtimeAcknowledged: true });
    await this.transition(States.SLEEP);
    return true;
  }

  /**
   * Start a new day
   */
  async startNewDay() {
    const wasReset = await storageManager.checkAndResetDay();
    if (wasReset || this.currentState === States.SLEEP) {
      // Check if it's a rest day
      const isRestDayToday = await this.isRestDayMode();
      if (isRestDayToday) {
        // Start from current time block (no traceback)
        const restState = this.getRestDayStateForTimeBlock();
        await this.transition(restState);
      } else {
        await this.transition(States.MORNING_PENDING);
      }
      return true;
    }
    return false;
  }

  /**
   * Force transition (for debugging/testing)
   */
  async forceState(state) {
    if (Object.values(States).includes(state)) {
      this.currentState = state;
      await this.saveState();
      await broadcastToTabs(MessageTypes.STATE_CHANGED, {
        oldState: null,
        newState: state,
        forced: true
      });
      return true;
    }
    return false;
  }
}

export const stateMachine = new StateMachine();
