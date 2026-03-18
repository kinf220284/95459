# Rest Day Mode - Implementation Summary

## Overview

Rest Day Mode provides research-backed recovery prompts for non-work days, based on Sonnentag & Fritz's recovery framework from the Journal of Organizational Behavior.

### Research Foundation
- **Psychological Detachment** - Mental disengagement from work (strongest effect on fatigue r=-0.42)
- **Relaxation** - Low activation calming activities
- **Mastery** - Learning/challenging activities outside work
- **Control** - Autonomy over how you spend time

---

## User Flow

### Time Blocks
| Block | Hours | Check-in Title |
|-------|-------|----------------|
| Morning | 5am - 12pm | "Good morning" |
| Afternoon | 12pm - 5pm | "Good afternoon" |
| Evening | 5pm - bedtime | "Winding down" |

### Key Behavior: No Traceback
- User opens browser at 3pm → shows **Afternoon** check-in only (skips morning)
- User opens browser at 7pm → shows **Evening** check-in only
- Each block is independent - no "what did you do this morning?"

### Check-in Flow

1. **Overlay appears** with time-appropriate greeting
2. **User chooses**:
   - Type a custom goal → micro-actions appear → submit
   - Click "Just rest" → activity picker with 3 pre-selected activities
3. **Submit** → floating bubble shows with selected activities
4. **Next time block** → new check-in appears (if not already set)
5. **Bedtime** → bedtime overlay

### Activity Picker
- Shows all activities grouped by recovery type (detachment/relaxation/mastery/control)
- 3 randomly pre-selected (1 detachment, 1 relaxation, 1 mastery or control)
- User can customize selection before submitting

---

## States

### Work Day States
```
NOT_STARTED → MORNING_PENDING → WORK_HOURS → LOGOFF_PENDING → EVENING_ACTIVE → BEDTIME → SLEEP
```

### Rest Day States
```
SLEEP → REST_[MORNING|AFTERNOON|EVENING]_PENDING → REST_ACTIVE → (next block) → BEDTIME → SLEEP
```

### State Transitions
- `REST_MORNING_PENDING` → user submits → `REST_ACTIVE`
- 12pm alarm → `REST_ACTIVE` → `REST_AFTERNOON_PENDING` (if no afternoon intention)
- 5pm alarm → `REST_ACTIVE` → `REST_EVENING_PENDING` (if no evening intention)
- Bedtime alarm → `BEDTIME`

---

## Files Modified

### 1. `src/shared/constants.js`
- Added `REST_*` states (REST_MORNING_PENDING, REST_AFTERNOON_PENDING, REST_EVENING_PENDING, REST_ACTIVE)
- Added `REST_*` overlay types (REST_MORNING, REST_AFTERNOON, REST_EVENING)
- Added `restDays` setting (default: `[0, 6]` for Sunday/Saturday)
- Added `RestActivities` object with 4 recovery dimensions
- Added `REST_AFTERNOON` and `REST_EVENING` alarm names

### 2. `src/shared/time-utils.js`
- Added `isRestDay(restDays)` - checks if today is a configured rest day
- Added `getTimeBlock()` - returns 'morning', 'afternoon', or 'evening'

### 3. `src/shared/messaging.js`
- Added `sendToActiveTab()` - sends message to currently active tab (bug fix)

### 4. `src/background/state-machine.js`
- Added `isRestDayMode()` and `getRestDayStateForTimeBlock()` methods
- Updated `validateAndCorrectState()` to handle SLEEP → rest day transitions
- Updated `isValidTransition()` with rest day state transitions
- Updated `onStateEnter()` to show rest day overlays (with logging)
- Added `setRestDayIntention()` handler
- Updated transitions from `REST_ACTIVE` to next time block's pending state

### 5. `src/background/service-worker.js`
- Added rest day initialization logic
- Added `SET_REST_DAY_INTENTION` message handler
- Added `chrome.tabs.onActivated` listener for showing overlays on tab focus
- Added debug logging for state transitions

### 6. `src/background/alarm-manager.js`
- Added `setRestDayAlarms()`, `setRestAfternoonAlarm()`, `setRestEveningAlarm()`
- Added `handleRestAfternoon()` and `handleRestEvening()` alarm handlers
- Updated `handleBedtime()` to work with rest day states
- Added `REST_ACTIVE` case to `setupAlarmsForState()`

### 7. `src/background/storage-manager.js`
- Fixed `getSettings()` to merge with defaults (ensures `restDays` exists)

### 8. `src/content/content-script.js`
- Added `REST_*` states and overlay types (inlined constants)
- Added `RestActivities` object
- Added `isRestDay()` and `getTimeBlock()` helper functions
- Added `getPreselectedActivities()` - picks random activities
- Added `createActivityPicker()` - reusable activity picker component
- Added `createRestDayMorningOverlay()`, `createRestDayAfternoonOverlay()`, `createRestDayEveningOverlay()`
- Updated `OverlayManager.show()` switch to handle REST_* overlay types
- Updated `handleStateChange()` to show rest day overlays
- Added `extensionContextValid` flag for error handling
- Added `cleanupOnContextInvalidated()` for cleanup

### 9. `src/content/styles/overlay.css`
- Added `.overlay-card-rest` with soft green glow (calming, recovery-focused)
- Added `.activity-picker`, `.activity-category`, `.activity-option` styles
- Added `.overlay-button-rest` green button style
- Added `restInputGlow` animation for rest day inputs

### 10. `src/settings/settings.html`
- Renamed "Weekend mode" to "Rest day mode"
- Added rest days picker (7 day checkboxes)
- Updated dev tools with rest day states in force state dropdown

### 11. `src/settings/settings.js`
- Added `restDaysCheckboxes` handling
- Added `updateRestDaysVisibility()` function
- Updated `saveSettings()` to collect and save rest days
- Updated `formatStateName()` with rest day state names

### 12. `src/settings/settings.css`
- Added `.rest-days-picker` and `.day-checkbox` styles

---

## Copy/Messaging

### Rest Day Morning (5am-12pm)
- Title: "Good morning"
- Subtitle: "What's calling to you today?"
- Placeholder: "Rest, or one small thing..."
- Button: "Just rest"
- Footer: "No rush. No pressure."

### Rest Day Afternoon (12pm-5pm)
- Title: "Good afternoon"
- Subtitle: "How would you like to spend your afternoon?"
- Placeholder: "Rest, or one small thing..."
- Button: "Just rest"
- Footer: "Your afternoon. Your pace."

### Rest Day Evening (5pm+)
- Title: "Winding down"
- Subtitle: "How would you like to spend your evening?"
- Placeholder: "Rest and recharge..."
- Button: "I'll rest"
- Footer: "Your time. No obligations."

---

## Debugging

### Console Logs to Check

**Service Worker Console** (`chrome://extensions` → Service worker):
```
validateAndCorrectState: { savedState, isAfterMidnight, weekendModeEnabled, restDays, currentDay, isRestDayToday }
Waking from SLEEP on rest day, starting from current time block: REST_AFTERNOON_PENDING
onStateEnter: REST_AFTERNOON_PENDING - showing overlay
sendToActiveTab: found X active tabs
```

**Page Console**:
```
95459 content: received message SHOW_OVERLAY REST_AFTERNOON
95459 content: showing overlay REST_AFTERNOON
95459: showOverlay called with type: REST_AFTERNOON
95459: Appending overlay element to shadow DOM
```

### Common Issues

1. **"Extension context invalidated" error**
   - Cause: Extension was reloaded but page has old content script
   - Fix: Refresh the page after reloading extension

2. **Overlay not showing**
   - Check service worker console for state transitions
   - Check if `isRestDayToday` is true in validateAndCorrectState log
   - Verify `sendToActiveTab` found active tabs

3. **Wrong state on rest day**
   - Check `restDays` array in settings (should include current day number)
   - Verify `weekendModeEnabled` is true
   - Check `getTimeBlock()` returns correct value for current time

---

## Settings Storage

```javascript
{
  logoffTime: '18:30',
  bedtime: '22:30',
  audioEnabled: true,
  volume: 0.7,
  weekendModeEnabled: true,  // Enables rest day mode
  restDays: [0, 6]           // 0=Sunday, 6=Saturday
}
```

## Today's Data Storage

```javascript
{
  date: '2024-03-15',
  morningIntention: null,           // Work day
  restMorningIntention: null,       // Rest day morning
  restAfternoonIntention: null,     // Rest day afternoon
  restEveningIntention: null,       // Rest day evening
  eveningTask: null,
  microActions: [],
  logoffTime: null,
  dismissCount: 0,
  tiredBrainTriggered: false,
  bedtimeAcknowledged: false
}
```
