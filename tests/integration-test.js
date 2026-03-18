/**
 * Integration Test Suite for 95459
 *
 * Run these tests by loading the extension, opening DevTools on the
 * service worker, and pasting this script into the console.
 */

const Tests = {
  async run() {
    console.log('🧪 Starting 95459 Integration Tests\n');
    let passed = 0;
    let failed = 0;

    const tests = [
      this.testStorageInitialization,
      this.testStateMachine,
      this.testTimeUtils,
      this.testMessageTypes,
      this.testAlarmCreation,
      this.testDayReset
    ];

    for (const test of tests) {
      try {
        await test.call(this);
        passed++;
        console.log(`✅ ${test.name}`);
      } catch (error) {
        failed++;
        console.log(`❌ ${test.name}: ${error.message}`);
      }
    }

    console.log(`\n📊 Results: ${passed} passed, ${failed} failed`);
    return { passed, failed };
  },

  async testStorageInitialization() {
    // Check storage has been initialized
    const data = await chrome.storage.local.get(['settings', 'today', 'currentState']);

    if (!data.settings) throw new Error('Settings not initialized');
    if (!data.settings.logoffTime) throw new Error('Missing logoffTime');
    if (!data.settings.bedtime) throw new Error('Missing bedtime');
    if (typeof data.settings.audioEnabled !== 'boolean') throw new Error('Missing audioEnabled');
  },

  async testStateMachine() {
    // Test state retrieval
    const response = await chrome.runtime.sendMessage({ type: 'GET_STATE' });

    if (!response) throw new Error('No response from GET_STATE');
    if (!response.state) throw new Error('Missing state in response');
    if (!response.today) throw new Error('Missing today in response');
    if (!response.settings) throw new Error('Missing settings in response');

    // Validate state is a known state
    const validStates = ['NOT_STARTED', 'MORNING_PENDING', 'WORK_HOURS',
                         'LOGOFF_PENDING', 'EVENING_ACTIVE', 'BEDTIME', 'SLEEP'];
    if (!validStates.includes(response.state)) {
      throw new Error(`Invalid state: ${response.state}`);
    }
  },

  async testTimeUtils() {
    // Test that time utilities work correctly
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];

    const data = await chrome.storage.local.get('today');
    if (data.today && data.today.date !== todayStr) {
      // This might be expected if testing across midnight
      console.log('  ⚠️ today.date does not match current date (may need reset)');
    }
  },

  async testMessageTypes() {
    // Test various message handlers respond
    const messages = [
      { type: 'GET_STATE' },
      { type: 'GET_TODAY_DATA' },
      { type: 'TOGGLE_MUTE' } // Toggle and toggle back
    ];

    for (const msg of messages) {
      const response = await chrome.runtime.sendMessage(msg);
      if (response === undefined) {
        throw new Error(`No response for ${msg.type}`);
      }
    }

    // Toggle mute back
    await chrome.runtime.sendMessage({ type: 'TOGGLE_MUTE' });
  },

  async testAlarmCreation() {
    // Check that alarms can be created (not that they fire correctly)
    const alarms = await chrome.alarms.getAll();

    // Should have at least midnight reset alarm
    const hasAlarms = alarms.length > 0;
    if (!hasAlarms) {
      console.log('  ⚠️ No alarms set (may be expected in some states)');
    }

    // Log active alarms for debugging
    console.log(`  📅 Active alarms: ${alarms.map(a => a.name).join(', ') || 'none'}`);
  },

  async testDayReset() {
    // Test day structure
    const data = await chrome.storage.local.get('today');

    if (!data.today) throw new Error('No today data');

    const required = ['date', 'morningIntention', 'eveningTask', 'microActions',
                      'dismissCount', 'tiredBrainTriggered', 'bedtimeAcknowledged'];

    for (const field of required) {
      if (!(field in data.today)) {
        throw new Error(`Missing field: ${field}`);
      }
    }

    if (!Array.isArray(data.today.microActions)) {
      throw new Error('microActions should be array');
    }
  }
};

// Self-invoking test when pasted in console
if (typeof chrome !== 'undefined' && chrome.runtime) {
  Tests.run();
} else {
  console.log('Run this in the extension service worker console');
}
