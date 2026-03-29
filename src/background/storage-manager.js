import { StorageKeys, DefaultSettings, DevSettings, Timing } from '../shared/constants.js';
import { getTodayDateString, isNewDay, setDevTimeOverride, setDevDateOverride } from '../shared/time-utils.js';

/**
 * Storage manager for chrome.storage.local
 */
class StorageManager {
  /**
   * Get a value from storage
   */
  async get(key) {
    const result = await chrome.storage.local.get(key);
    return result[key];
  }

  /**
   * Set a value in storage
   */
  async set(key, value) {
    await chrome.storage.local.set({ [key]: value });
  }

  /**
   * Get multiple values from storage
   */
  async getMultiple(keys) {
    return chrome.storage.local.get(keys);
  }

  /**
   * Initialize storage with defaults if needed
   */
  async initialize() {
    const settings = await this.get(StorageKeys.SETTINGS);
    if (!settings) {
      await this.set(StorageKeys.SETTINGS, DefaultSettings);
    }

    const history = await this.get(StorageKeys.HISTORY);
    if (!history) {
      await this.set(StorageKeys.HISTORY, []);
    }

    // Check if this is first run
    const firstRun = await this.get(StorageKeys.FIRST_RUN);
    if (firstRun === undefined) {
      await this.set(StorageKeys.FIRST_RUN, true);
    }

    // Initialize or reset today's data
    await this.checkAndResetDay();
  }

  /**
   * Check if it's a new day and reset data if needed
   */
  async checkAndResetDay() {
    const today = await this.get(StorageKeys.TODAY);
    const todayDateStr = getTodayDateString();

    if (!today || isNewDay(today.date)) {
      // Archive yesterday's data if it exists
      if (today && today.date) {
        await this.archiveDay(today);
      }

      // Create fresh today data
      const newToday = this.createEmptyDay(todayDateStr);
      await this.set(StorageKeys.TODAY, newToday);
      return true; // Day was reset
    }

    return false; // Same day
  }

  /**
   * Create an empty day data structure
   * Note: morningIntention removed - eveningTask is now set in morning check-in
   */
  createEmptyDay(dateStr) {
    return {
      date: dateStr,
      eveningTask: null,              // Set during MORNING_PENDING (moved from logoff)
      microActions: [],               // Set during MORNING_PENDING (moved from logoff)
      goalLockedAt: null,             // When goal became locked (2hr before logoff)
      logoffRitualCompleted: false,   // Did user complete the transition ritual?
      logoffTime: null,               // When ritual was completed
      dismissCount: 0,
      tiredBrainTriggered: false,
      bedtimeAcknowledged: false,
      // Rest day intentions (unchanged)
      restMorningIntention: null,
      restAfternoonIntention: null,
      restEveningIntention: null
    };
  }

  /**
   * Archive a day to history
   */
  async archiveDay(dayData) {
    const history = await this.get(StorageKeys.HISTORY) || [];

    // Add to history
    history.unshift(dayData);

    // Keep only last N days
    if (history.length > Timing.HISTORY_DAYS_TO_KEEP) {
      history.splice(Timing.HISTORY_DAYS_TO_KEEP);
    }

    await this.set(StorageKeys.HISTORY, history);
  }

  /**
   * Get today's data
   */
  async getToday() {
    await this.checkAndResetDay();
    return this.get(StorageKeys.TODAY);
  }

  /**
   * Update today's data
   */
  async updateToday(updates) {
    const today = await this.getToday();
    const updated = { ...today, ...updates };
    await this.set(StorageKeys.TODAY, updated);
    return updated;
  }

  /**
   * Get settings (merged with defaults)
   */
  async getSettings() {
    const settings = await this.get(StorageKeys.SETTINGS);
    // Merge with defaults to ensure new settings like restDays are present
    return { ...DefaultSettings, ...settings };
  }

  /**
   * Update settings
   */
  async updateSettings(updates) {
    const settings = await this.getSettings();
    const updated = { ...settings, ...updates };
    await this.set(StorageKeys.SETTINGS, updated);
    return updated;
  }

  /**
   * Get current state
   */
  async getCurrentState() {
    return this.get(StorageKeys.CURRENT_STATE);
  }

  /**
   * Set current state
   */
  async setCurrentState(state) {
    await this.set(StorageKeys.CURRENT_STATE, state);
  }

  /**
   * Check and clear first run flag
   */
  async checkFirstRun() {
    const isFirstRun = await this.get(StorageKeys.FIRST_RUN);
    if (isFirstRun) {
      await this.set(StorageKeys.FIRST_RUN, false);
    }
    return isFirstRun === true;
  }

  /**
   * Get bubble position
   */
  async getBubblePosition() {
    return this.get(StorageKeys.BUBBLE_POSITION);
  }

  /**
   * Save bubble position
   */
  async saveBubblePosition(position) {
    await this.set(StorageKeys.BUBBLE_POSITION, position);
  }

  /**
   * Increment dismiss count
   */
  async incrementDismissCount() {
    const today = await this.getToday();
    const newCount = (today.dismissCount || 0) + 1;
    await this.updateToday({ dismissCount: newCount });
    return newCount;
  }

  /**
   * Get dev settings
   */
  async getDevSettings() {
    const devSettings = await this.get(StorageKeys.DEV_SETTINGS);
    return devSettings || { ...DevSettings };
  }

  /**
   * Set dev settings
   */
  async setDevSettings(updates) {
    const current = await this.getDevSettings();
    const updated = { ...current, ...updates };
    await this.set(StorageKeys.DEV_SETTINGS, updated);
    return updated;
  }

  /**
   * Restore dev time overrides from storage (call on service worker wake)
   */
  async restoreDevOverrides() {
    const devSettings = await this.getDevSettings();
    if (devSettings.timeOverride) {
      setDevTimeOverride(devSettings.timeOverride);
    }
    if (devSettings.dateOverride) {
      setDevDateOverride(devSettings.dateOverride);
    }
    return devSettings;
  }
}

export const storageManager = new StorageManager();
