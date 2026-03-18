# 95459 Architecture & Implementation Details

## Overview

95459 is a Chrome Manifest V3 extension with a service worker background, content scripts for overlays, and supporting UI pages.

---

## Core Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           CHROME EXTENSION                               │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌─────────────────────────────────────────────────────────────────┐    │
│  │                    SERVICE WORKER (Background)                    │    │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │    │
│  │  │ State       │  │ Alarm       │  │ Storage                 │  │    │
│  │  │ Machine     │←→│ Manager     │←→│ Manager                 │  │    │
│  │  │             │  │             │  │ (chrome.storage.local)  │  │    │
│  │  └──────┬──────┘  └──────┬──────┘  └─────────────────────────┘  │    │
│  │         │                │                                       │    │
│  │         └────────┬───────┘                                       │    │
│  │                  │ chrome.runtime.onMessage                      │    │
│  └──────────────────┼───────────────────────────────────────────────┘    │
│                     │                                                    │
│  ┌──────────────────┼───────────────────────────────────────────────┐   │
│  │                  ↓           CONTENT SCRIPTS                      │   │
│  │  ┌─────────────────────────────────────────────────────────────┐ │   │
│  │  │                    Overlay Manager                           │ │   │
│  │  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐   │ │   │
│  │  │  │ Morning      │  │ Logoff       │  │ Evening          │   │ │   │
│  │  │  │ Check-in     │  │ Ritual       │  │ Prompt           │   │ │   │
│  │  │  └──────────────┘  └──────────────┘  └──────────────────┘   │ │   │
│  │  │  ┌──────────────┐  ┌──────────────┐                         │ │   │
│  │  │  │ Tired Brain  │  │ Bedtime PiP  │  (Shadow DOM isolated)  │ │   │
│  │  │  └──────────────┘  └──────────────┘                         │ │   │
│  │  └─────────────────────────────────────────────────────────────┘ │   │
│  │  ┌─────────────────────────────────────────────────────────────┐ │   │
│  │  │                   Floating Bubble                            │ │   │
│  │  │             (Draggable, shows in evening mode)               │ │   │
│  │  └─────────────────────────────────────────────────────────────┘ │   │
│  └──────────────────────────────────────────────────────────────────┘   │
│                                                                          │
│  ┌─────────────────────┐  ┌─────────────────────┐                       │
│  │  Popup UI           │  │  Settings Page      │                       │
│  │  (popup.html)       │  │  (settings.html)    │                       │
│  └─────────────────────┘  └─────────────────────┘                       │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## State Machine

### States & Transitions

```
NOT_STARTED ──────→ MORNING_PENDING ──────→ WORK_HOURS
     │                    ↑                      │
     │                    │                      │ (logoff time)
     │                    │                      ↓
     │              SLEEP ←──── BEDTIME ←──── LOGOFF_PENDING
     │                ↑            ↑               │
     │                │            │               │ (user completes)
     │           (midnight)   (bedtime)            ↓
     │                │            └────────── EVENING_ACTIVE
     └────────────────┴─────────────────────────────────────────
                           (new day)
```

### State Definitions

| State | Description | Entry Action |
|-------|-------------|--------------|
| `NOT_STARTED` | Initial state after install | None |
| `MORNING_PENDING` | Waiting for user to set morning intention | Show morning check-in overlay |
| `WORK_HOURS` | User is working, waiting for log-off time | Set log-off alarm |
| `LOGOFF_PENDING` | Log-off time reached, waiting for ritual | Show log-off ritual overlay |
| `EVENING_ACTIVE` | Evening mode, prompts active | Start evening prompt alarms, show bubble |
| `BEDTIME` | Bedtime reached | Show bedtime PiP/overlay |
| `SLEEP` | Post-midnight, waiting for new day | None |

### Implementation (`src/background/state-machine.js`)

```javascript
class StateMachine {
  currentState = States.NOT_STARTED;

  async transition(newState) {
    // 1. Validate transition is allowed
    if (!this.isValidTransition(this.currentState, newState)) return false;

    // 2. Update state
    this.currentState = newState;
    await this.saveState();

    // 3. Broadcast to all tabs
    await broadcastToTabs(MessageTypes.STATE_CHANGED, { newState });

    // 4. Execute state entry actions
    await this.onStateEnter(newState);
    return true;
  }

  isValidTransition(from, to) {
    const validTransitions = {
      [States.NOT_STARTED]: [States.MORNING_PENDING],
      [States.MORNING_PENDING]: [States.WORK_HOURS],
      [States.WORK_HOURS]: [States.LOGOFF_PENDING],
      [States.LOGOFF_PENDING]: [States.EVENING_ACTIVE],
      [States.EVENING_ACTIVE]: [States.BEDTIME],
      [States.BEDTIME]: [States.SLEEP],
      [States.SLEEP]: [States.MORNING_PENDING]
    };
    return validTransitions[from]?.includes(to);
  }
}
```

---

## Data Model

### Storage Structure (`chrome.storage.local`)

```javascript
{
  // Current day's data
  today: {
    date: "2024-01-15",              // YYYY-MM-DD
    morningIntention: "Finish report", // User's morning intention
    eveningTask: "Code for 30 min",   // Evening goal
    microActions: [                   // Breakdown steps
      { text: "Open IDE", done: true },
      { text: "Write function", done: false }
    ],
    logoffTime: "2024-01-15T18:32:00Z", // When user completed log-off
    dismissCount: 2,                    // Evening prompt dismissals
    tiredBrainTriggered: false,         // Has tired brain shown?
    bedtimeAcknowledged: false          // User acknowledged bedtime
  },

  // Historical data (last 30 days)
  history: [
    { date: "2024-01-14", morningIntention: "...", eveningTask: "...", ... }
  ],

  // User settings
  settings: {
    logoffTime: "18:30",    // HH:MM format
    bedtime: "22:30",
    audioEnabled: true,
    volume: 0.7             // 0.0 - 1.0
  },

  // Extension state
  currentState: "WORK_HOURS",
  bubblePosition: { x: 20, y: 20 },  // Bottom-right offset
  firstRun: false
}
```

### Day Reset Logic (`storage-manager.js`)

```javascript
async checkAndResetDay() {
  const today = await this.get('today');
  const todayDateStr = getTodayDateString(); // YYYY-MM-DD

  if (!today || today.date !== todayDateStr) {
    // Archive previous day
    if (today?.date) {
      await this.archiveDay(today);
    }
    // Create fresh day
    await this.set('today', this.createEmptyDay(todayDateStr));
    return true; // Day was reset
  }
  return false;
}
```

---

## Alarm System

### Alarm Types (`src/background/alarm-manager.js`)

| Alarm | Trigger | Action |
|-------|---------|--------|
| `LOGOFF_TIME` | User's configured log-off time | Transition to `LOGOFF_PENDING` |
| `BEDTIME` | User's configured bedtime | Transition to `BEDTIME` |
| `MIDNIGHT_RESET` | Midnight | Transition to `SLEEP`, reset day |
| `EVENING_PROMPT` | Every 20 minutes (recurring) | Show evening prompt overlay |

### Implementation

```javascript
class AlarmManager {
  async setLogoffAlarm(logoffTime) {
    const delayMs = getMillisecondsUntil(logoffTime);
    if (delayMs > 0) {
      await chrome.alarms.create('LOGOFF_TIME', {
        when: Date.now() + delayMs
      });
    }
  }

  async startEveningPrompts() {
    await chrome.alarms.create('EVENING_PROMPT', {
      delayInMinutes: 20,      // First prompt after 20 min
      periodInMinutes: 20      // Repeat every 20 min
    });
  }

  async handleAlarm(alarm) {
    switch (alarm.name) {
      case 'LOGOFF_TIME':
        if (stateMachine.getState() === States.WORK_HOURS) {
          await stateMachine.transition(States.LOGOFF_PENDING);
        }
        break;
      // ... other cases
    }
  }
}
```

---

## Overlay System

### Shadow DOM Isolation

All overlays use closed Shadow DOM to prevent style conflicts with host pages:

```javascript
class OverlayManager {
  async initialize() {
    this.container = document.createElement('div');
    this.container.style.cssText = `
      position: fixed !important;
      inset: 0 !important;
      z-index: 2147483647 !important;
    `;

    // Closed shadow = host page cannot access styles
    this.shadow = this.container.attachShadow({ mode: 'closed' });

    // Load CSS into shadow DOM
    const cssUrl = chrome.runtime.getURL('src/content/styles/overlay.css');
    const response = await fetch(cssUrl);
    const style = document.createElement('style');
    style.textContent = await response.text();
    this.shadow.appendChild(style);
  }
}
```

### 4-Second Button Delay

Prevents impulsive dismissal by requiring users to wait:

```javascript
function setupButtonDelay(button, isValidFn) {
  button.disabled = true;
  let countdown = 4;

  button.textContent = `${button.dataset.text} (${countdown})`;

  const interval = setInterval(() => {
    countdown--;
    if (countdown > 0) {
      button.textContent = `${button.dataset.text} (${countdown})`;
    } else {
      button.textContent = button.dataset.text;
      button.disabled = !isValidFn();
      clearInterval(interval);
    }
  }, 1000);
}
```

---

## Messaging System

### Message Flow

```
Content Script          Background Service Worker
     │                           │
     │── GET_STATE ─────────────→│
     │←────────────── response ──│
     │                           │
     │── SET_MORNING_INTENTION ─→│ → stateMachine.setMorningIntention()
     │←────────────── {success} ─│   → storageManager.updateToday()
     │                           │   → stateMachine.transition()
     │                           │
     │←── STATE_CHANGED ─────────│ (broadcast to all tabs)
     │                           │
     │←── SHOW_OVERLAY ──────────│ (from alarm handler)
     │                           │
```

### Message Handler Pattern

```javascript
// Background (service-worker.js)
chrome.runtime.onMessage.addListener(
  createMessageListener({
    [MessageTypes.GET_STATE]: async () => ({
      state: stateMachine.getState(),
      today: await storageManager.getToday(),
      settings: await storageManager.getSettings()
    }),

    [MessageTypes.SET_MORNING_INTENTION]: async (message) => {
      const success = await stateMachine.setMorningIntention(message.intention);
      return { success };
    }
  })
);

// Helper function for async handlers
function createMessageListener(handlers) {
  return (message, sender, sendResponse) => {
    const handler = handlers[message.type];
    if (handler) {
      const result = handler(message, sender);
      if (result instanceof Promise) {
        result.then(sendResponse);
        return true; // Keep channel open
      }
      sendResponse(result);
    }
  };
}
```

---

## Document Picture-in-Picture

### Bedtime PiP Implementation

```javascript
async function tryOpenBedtimePiP(data, onClose) {
  // Feature detection
  if (!('documentPictureInPicture' in window)) {
    return false; // Fall back to overlay
  }

  try {
    // Request PiP window
    const pipWindow = await window.documentPictureInPicture.requestWindow({
      width: 320,
      height: 180
    });

    // Inject styles directly (no external CSS in PiP)
    const style = document.createElement('style');
    style.textContent = `/* inline styles */`;
    pipWindow.document.head.appendChild(style);

    // Create content
    const container = document.createElement('div');
    container.innerHTML = `<div class="time">10:30 PM</div>...`;
    pipWindow.document.body.appendChild(container);

    // Handle close
    pipWindow.addEventListener('pagehide', () => {
      // PiP was closed
    });

    return true;
  } catch (error) {
    return false; // Fall back to overlay
  }
}
```

---

## Floating Bubble

### Draggable Component

```javascript
class FloatingBubble {
  handleDragStart(e) {
    this.isDragging = true;
    const rect = this.bubble.getBoundingClientRect();
    this.dragOffset = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  handleDragMove(e) {
    if (!this.isDragging) return;

    // Calculate position relative to bottom-right
    this.position.x = Math.max(10,
      Math.min(window.innerWidth - 66,
        window.innerWidth - e.clientX - (56 - this.dragOffset.x)));
    this.position.y = Math.max(10,
      Math.min(window.innerHeight - 66,
        window.innerHeight - e.clientY - (56 - this.dragOffset.y)));

    this.updatePosition();
  }

  handleDragEnd() {
    this.isDragging = false;
    // Persist position
    sendToBackground(MessageTypes.UPDATE_BUBBLE_POSITION, {
      position: this.position
    });
  }
}
```

---

## Time Utilities

### Key Functions (`src/shared/time-utils.js`)

```javascript
// Get milliseconds until a specific time (handles day rollover)
function getMillisecondsUntil(timeStr) {
  const targetTime = getTimeToday(timeStr); // e.g., "18:30"
  const now = new Date();

  if (targetTime <= now) {
    // Time passed, schedule for tomorrow
    targetTime.setDate(targetTime.getDate() + 1);
  }

  return targetTime.getTime() - now.getTime();
}

// Check if it's "after midnight" (12am-5am)
function isAfterMidnight() {
  const hour = new Date().getHours();
  return hour >= 0 && hour < 5;
}

// Check if it's a new day
function isNewDay(storedDateStr) {
  return getTodayDateString() !== storedDateStr;
}
```

---

## File Structure Reference

```
95459/
├── manifest.json                 # MV3 manifest
├── src/
│   ├── background/
│   │   ├── service-worker.js     # Entry point, message routing
│   │   ├── state-machine.js      # State management
│   │   ├── alarm-manager.js      # Chrome alarms
│   │   └── storage-manager.js    # chrome.storage wrapper
│   ├── content/
│   │   ├── content-script.js     # Self-contained (no ES modules)
│   │   └── styles/overlay.css    # All overlay styles
│   ├── popup/
│   │   ├── popup.html/js/css     # Extension popup
│   ├── settings/
│   │   ├── settings.html/js/css  # Options page
│   ├── onboarding/
│   │   ├── onboarding.html/js    # First-run experience
│   └── shared/
│       ├── constants.js          # Shared enums
│       ├── time-utils.js         # Date/time helpers
│       └── messaging.js          # Message helpers
└── assets/icons/                 # Extension icons
```

---

## Testing Checklist

### Manual Testing Steps

1. **Installation**
   - [ ] Load unpacked in chrome://extensions
   - [ ] Service worker starts without errors
   - [ ] Icons display correctly

2. **Morning Check-in**
   - [ ] Overlay appears on first tab load
   - [ ] 4-second button delay works
   - [ ] Intention saves to storage
   - [ ] State transitions to WORK_HOURS

3. **Log-off Alarm**
   - [ ] Alarm fires at configured time
   - [ ] Log-off overlay appears
   - [ ] Evening task + micro-actions save
   - [ ] State transitions to EVENING_ACTIVE

4. **Evening Mode**
   - [ ] Floating bubble appears
   - [ ] Bubble is draggable
   - [ ] Position persists across pages
   - [ ] Prompts appear every 20 minutes

5. **Tired Brain**
   - [ ] Triggers after 3 dismissals
   - [ ] Breathing animation works
   - [ ] Only triggers once per day

6. **Bedtime**
   - [ ] PiP opens (or overlay fallback)
   - [ ] Time updates in PiP
   - [ ] Acknowledgment transitions to SLEEP

7. **Day Reset**
   - [ ] Previous day archives to history
   - [ ] New day starts fresh
   - [ ] State returns to MORNING_PENDING

---

## Known Limitations

1. **Content Script ES Modules**: Chrome MV3 content scripts don't support ES modules, so all code is bundled into a single file.

2. **Document PiP Support**: Not all browsers support Document PiP. Falls back to overlay.

3. **Service Worker Lifecycle**: Service workers can be terminated. State persists in storage.

4. **Tab Communication**: Messages to tabs may fail if content script isn't loaded yet (handled gracefully).
