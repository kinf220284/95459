/**
 * Content script - main entry point
 * Note: Content scripts don't support ES modules, so we inline necessary code
 */

// Guard against double injection (can happen when service worker re-injects)
if (window._95459ContentScriptLoaded) {
  console.log('95459: Content script already loaded, skipping');
} else {
  window._95459ContentScriptLoaded = true;

console.log('95459 SCRIPT START - if you see this, script is loading');

// Constants (inlined from shared/constants.js)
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

const MessageTypes = {
  GET_STATE: 'GET_STATE',
  STATE_CHANGED: 'STATE_CHANGED',
  SHOW_OVERLAY: 'SHOW_OVERLAY',
  HIDE_OVERLAY: 'HIDE_OVERLAY',
  SET_MORNING_INTENTION: 'SET_MORNING_INTENTION',
  SET_EVENING_TASK: 'SET_EVENING_TASK',
  COMPLETE_LOGOFF: 'COMPLETE_LOGOFF',
  DISMISS_PROMPT: 'DISMISS_PROMPT',
  COMPLETE_MICRO_ACTION: 'COMPLETE_MICRO_ACTION',
  ACKNOWLEDGE_BEDTIME: 'ACKNOWLEDGE_BEDTIME',
  TOGGLE_MUTE: 'TOGGLE_MUTE',
  GET_TODAY_DATA: 'GET_TODAY_DATA',
  UPDATE_BUBBLE_POSITION: 'UPDATE_BUBBLE_POSITION'
};

const OverlayTypes = {
  MORNING_CHECKIN: 'MORNING_CHECKIN',
  LOGOFF_RITUAL: 'LOGOFF_RITUAL',
  EVENING_PROMPT: 'EVENING_PROMPT',
  TIRED_BRAIN: 'TIRED_BRAIN',
  ONBOARDING: 'ONBOARDING',
  BEDTIME_PIP: 'BEDTIME_PIP',
  // Rest day overlays
  REST_MORNING: 'REST_MORNING',
  REST_AFTERNOON: 'REST_AFTERNOON',
  REST_EVENING: 'REST_EVENING'
};

// Rest Activities based on Sonnentag's 4 recovery dimensions
// All activities are specific micro-actions, not vague intentions
const RestActivities = {
  detachment: [
    "Put phone in another room for 1 hour",
    "Take a 20-minute walk without headphones",
    "Sit outside for 15 minutes with no devices"
  ],
  relaxation: [
    "Do 5 minutes of slow deep breathing",
    "Lie down with eyes closed for 10 minutes",
    "Listen to one album or playlist start to finish"
  ],
  mastery: [
    "Spend 30 minutes on a hobby project",
    "Read one chapter of a book",
    "Complete one puzzle or play one board game"
  ],
  control: [
    "Take a 15-minute nap",
    "Call or text one friend or family member",
    "Cook or prepare one meal from scratch"
  ]
};

const Timing = {
  BUTTON_DELAY_SECONDS: 4
};

// Helper to check if today is a weekend
function isWeekend() {
  const day = new Date().getDay();
  return day === 0 || day === 6; // Sunday = 0, Saturday = 6
}

// Helper to check if today is a rest day (using configured rest days)
function isRestDay(restDays = [0, 6]) {
  const day = new Date().getDay();
  return restDays.includes(day);
}

// Get current time block
function getTimeBlock() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  return 'evening';
}

// Get randomly pre-selected rest activities (1 detachment, 1 relaxation, 1 mastery or control)
function getPreselectedActivities() {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const masteryOrControl = Math.random() > 0.5 ? RestActivities.mastery : RestActivities.control;

  return [
    { category: 'detachment', text: pick(RestActivities.detachment) },
    { category: 'relaxation', text: pick(RestActivities.relaxation) },
    { category: Math.random() > 0.5 ? 'mastery' : 'control', text: pick(masteryOrControl) }
  ];
}

// Track if extension context is still valid
let extensionContextValid = true;

// Messaging helpers
async function sendToBackground(type, data = {}) {
  // Don't try if we know context is invalid
  if (!extensionContextValid) {
    return null;
  }

  try {
    return await chrome.runtime.sendMessage({ type, ...data });
  } catch (error) {
    // Check for extension context invalidated error
    if (error.message?.includes('Extension context invalidated')) {
      console.warn('95459: Extension was reloaded. Please refresh the page.');
      extensionContextValid = false;
      // Clean up any visible overlays
      cleanupOnContextInvalidated();
      return null;
    }
    console.error('Error sending message:', error);
    return null;
  }
}

// Clean up when extension context is invalidated
function cleanupOnContextInvalidated() {
  // Remove overlay container if present
  const overlayContainer = document.getElementById('95459-overlay-container');
  if (overlayContainer) {
    overlayContainer.remove();
  }
  // Remove bubble container if present
  const bubbleContainer = document.getElementById('95459-bubble-container');
  if (bubbleContainer) {
    bubbleContainer.remove();
  }
}

// Overlay Manager
class OverlayManager {
  constructor() {
    this.container = null;
    this.shadow = null;
    this.currentOverlay = null;
    this.currentOverlayType = null;
  }

  async initialize() {
    if (this.container) return;

    this.container = document.createElement('div');
    this.container.id = '95459-overlay-container';
    this.container.style.cssText = `
      position: fixed !important;
      inset: 0 !important;
      z-index: 2147483647 !important;
      pointer-events: none !important;
    `;

    this.shadow = this.container.attachShadow({ mode: 'closed' });
    await this.loadStyles();
    document.body.appendChild(this.container);
  }

  async loadStyles() {
    try {
      const cssUrl = chrome.runtime.getURL('src/content/styles/overlay.css');
      const response = await fetch(cssUrl);
      const cssText = await response.text();
      const style = document.createElement('style');
      style.textContent = cssText;
      this.shadow.appendChild(style);
    } catch (error) {
      console.error('Failed to load styles:', error);
    }
  }

  async show(overlayType, data = {}) {
    console.log('95459: OverlayManager.show called', { overlayType, currentType: this.currentOverlayType });

    // Block re-entry while show() is in progress
    if (this._showInProgress) {
      console.log('95459: show() already in progress, skipping');
      return;
    }

    // Don't recreate if already showing this overlay type
    if (this.currentOverlayType === overlayType && this.currentOverlay) {
      console.log('95459: Overlay already showing, skipping');
      return;
    }

    this._showInProgress = true;
    try {
      await this.initialize();
      this.hide();

      let overlayElement;
      const onClose = () => this.hide();

      switch (overlayType) {
        case OverlayTypes.MORNING_CHECKIN:
          // Check if weekend mode is enabled and it's a weekend
          console.log('95459: Creating morning overlay, isWeekend:', isWeekend(), 'weekendMode:', data.settings?.weekendModeEnabled);
          if (data.settings?.weekendModeEnabled !== false && isWeekend()) {
            overlayElement = createWeekendCheckinOverlay(data, onClose);
          } else {
            overlayElement = createMorningCheckinOverlay(data, onClose);
          }
          break;
      case OverlayTypes.LOGOFF_RITUAL:
        overlayElement = createLogoffRitualOverlay(data, onClose);
        break;
      case OverlayTypes.EVENING_PROMPT:
        overlayElement = createEveningPromptOverlay(data, onClose);
        break;
      case OverlayTypes.TIRED_BRAIN:
        overlayElement = createTiredBrainOverlay(data, onClose);
        break;
      case OverlayTypes.BEDTIME_PIP:
        // Try Document PiP first, fall back to overlay
        if (await tryOpenBedtimePiP(data, onClose)) {
          return; // PiP opened successfully
        }
        overlayElement = createBedtimeOverlay(data, onClose);
        break;
      // Rest day overlays
      case OverlayTypes.REST_MORNING:
        overlayElement = createRestDayMorningOverlay(data, onClose);
        break;
      case OverlayTypes.REST_AFTERNOON:
        overlayElement = createRestDayAfternoonOverlay(data, onClose);
        break;
      case OverlayTypes.REST_EVENING:
        overlayElement = createRestDayEveningOverlay(data, onClose);
        break;
      default:
        console.warn('Unknown overlay type:', overlayType);
        return;
      }

      if (overlayElement) {
        console.log('95459: Appending overlay element to shadow DOM');
        overlayElement.style.pointerEvents = 'auto';
        this.shadow.appendChild(overlayElement);
        this.currentOverlay = overlayElement;
        this.currentOverlayType = overlayType;
        this.container.style.pointerEvents = 'auto';
        console.log('95459: Overlay should now be visible');
      } else {
        console.error('95459: No overlay element created for type:', overlayType);
      }
    } catch (error) {
      console.error('95459: Error creating overlay:', error);
    } finally {
      this._showInProgress = false;
    }
  }

  hide() {
    if (this.currentOverlay) {
      this.currentOverlay.remove();
      this.currentOverlay = null;
      this.currentOverlayType = null;
      this.container.style.pointerEvents = 'none';
    }
  }
}

// Floating Bubble
class FloatingBubble {
  constructor() {
    this.container = null;
    this.shadow = null;
    this.bubble = null;
    this.isDragging = false;
    this.position = { x: 20, y: 20 };
    this.today = null;
  }

  async initialize(today) {
    if (this.container) return;
    this.today = today;

    const state = await sendToBackground(MessageTypes.GET_STATE);
    if (state?.bubblePosition) {
      this.position = state.bubblePosition;
    }

    this.container = document.createElement('div');
    this.container.id = '95459-bubble-container';
    this.container.style.cssText = `
      position: fixed !important;
      z-index: 2147483646 !important;
      pointer-events: none !important;
    `;

    this.shadow = this.container.attachShadow({ mode: 'closed' });
    await this.loadStyles();
    this.createBubble();
    document.body.appendChild(this.container);
    this.updatePosition();
  }

  async loadStyles() {
    try {
      const cssUrl = chrome.runtime.getURL('src/content/styles/overlay.css');
      const response = await fetch(cssUrl);
      const cssText = await response.text();
      const style = document.createElement('style');
      style.textContent = cssText;
      this.shadow.appendChild(style);
    } catch (error) {
      console.error('Failed to load bubble styles:', error);
    }
  }

  createBubble() {
    this.bubble = document.createElement('div');
    this.bubble.className = 'floating-bubble';
    this.bubble.style.pointerEvents = 'auto';

    const completedCount = this.today?.microActions?.filter(a => a.done).length || 0;
    const totalCount = this.today?.microActions?.length || 0;

    // Determine if this is a rest day and get the appropriate intention
    const intention = this.getIntention();
    const isRestDay = this.isRestDayMode();

    this.bubble.innerHTML = `
      <span class="floating-bubble-icon">${isRestDay ? '☀️' : '🌙'}</span>
      <div class="floating-bubble-tooltip">
        ${intention}
        ${totalCount > 0 ? `<br>${completedCount}/${totalCount} steps done` : ''}
      </div>
    `;

    // Store bound handlers for cleanup
    this._boundDragStart = (e) => this.handleDragStart(e);
    this._boundDragMove = (e) => this.handleDragMove(e);
    this._boundDragEnd = () => this.handleDragEnd();

    this.bubble.addEventListener('mousedown', this._boundDragStart);
    document.addEventListener('mousemove', this._boundDragMove);
    document.addEventListener('mouseup', this._boundDragEnd);

    this.shadow.appendChild(this.bubble);
  }

  isRestDayMode() {
    // Check if today has rest day intentions
    return !!(this.today?.restMorningIntention || this.today?.restAfternoonIntention || this.today?.restEveningIntention);
  }

  getIntention() {
    // Return the most recent rest day intention, or evening task for work days
    if (this.today?.restEveningIntention) return this.today.restEveningIntention;
    if (this.today?.restAfternoonIntention) return this.today.restAfternoonIntention;
    if (this.today?.restMorningIntention) return this.today.restMorningIntention;
    if (this.today?.eveningTask) return this.today.eveningTask;
    return this.isRestDayMode() ? 'Rest day active' : 'Evening mode active';
  }

  updatePosition() {
    if (!this.bubble) return;
    this.bubble.style.position = 'fixed';
    this.bubble.style.right = `${this.position.x}px`;
    this.bubble.style.bottom = `${this.position.y}px`;
  }

  handleDragStart(e) {
    if (e.button !== 0) return;
    this.isDragging = true;
    this.hasMoved = false;
    const rect = this.bubble.getBoundingClientRect();
    this.dragOffset = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    this.bubble.style.cursor = 'grabbing';
    e.preventDefault();
  }

  handleDragMove(e) {
    if (!this.isDragging) return;
    this.hasMoved = true;
    this.position.x = Math.max(10, Math.min(window.innerWidth - 66, window.innerWidth - e.clientX - (56 - this.dragOffset.x)));
    this.position.y = Math.max(10, Math.min(window.innerHeight - 66, window.innerHeight - e.clientY - (56 - this.dragOffset.y)));
    this.updatePosition();
  }

  handleDragEnd() {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.bubble.style.cursor = 'grab';
    if (this.hasMoved) {
      sendToBackground(MessageTypes.UPDATE_BUBBLE_POSITION, { position: this.position });
    }
  }

  update(today) {
    this.today = today;
    if (this.bubble) {
      const completedCount = today?.microActions?.filter(a => a.done).length || 0;
      const totalCount = today?.microActions?.length || 0;
      const intention = this.getIntention();
      const isRestDay = this.isRestDayMode();

      const tooltip = this.bubble.querySelector('.floating-bubble-tooltip');
      if (tooltip) {
        tooltip.innerHTML = `
          ${intention}
          ${totalCount > 0 ? `<br>${completedCount}/${totalCount} steps done` : ''}
        `;
      }

      const icon = this.bubble.querySelector('.floating-bubble-icon');
      if (icon) {
        icon.textContent = isRestDay ? '☀️' : '🌙';
      }
    }
  }

  show() {
    if (this.container) this.container.style.display = 'block';
  }

  hide() {
    if (this.container) this.container.style.display = 'none';
  }

  destroy() {
    // Clean up all event listeners
    if (this._boundDragStart) {
      this.bubble?.removeEventListener('mousedown', this._boundDragStart);
      this._boundDragStart = null;
    }
    if (this._boundDragMove) {
      document.removeEventListener('mousemove', this._boundDragMove);
      document.removeEventListener('mouseup', this._boundDragEnd);
      this._boundDragMove = null;
      this._boundDragEnd = null;
    }
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
  }
}

// Overlay creation functions
function setupButtonDelay(button, getValidState = () => button.dataset.valid === 'true') {
  // Clean up any existing interval from previous call (prevents glitching)
  if (button._95459CountdownInterval) {
    clearInterval(button._95459CountdownInterval);
    button._95459CountdownInterval = null;
  }

  button.disabled = true;
  button.dataset.counting = 'true';
  let countdown = Timing.BUTTON_DELAY_SECONDS;
  const originalText = button.dataset.text;

  button.textContent = `${originalText} (${countdown})`;

  button._95459CountdownInterval = setInterval(() => {
    countdown--;
    if (countdown > 0) {
      button.textContent = `${originalText} (${countdown})`;
    } else {
      button.textContent = originalText;
      button.dataset.counting = 'false';
      button.disabled = !getValidState();
      clearInterval(button._95459CountdownInterval);
      button._95459CountdownInterval = null;
      // Input handlers set disabled directly - no MutationObserver needed
    }
  }, 1000);
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function getGreeting(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function createMorningCheckinOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';
  const greeting = getGreeting(new Date().getHours());

  container.innerHTML = `
    <div class="overlay-card overlay-card-morning">
      <h1 class="overlay-title">${greeting}</h1>
      <p class="overlay-subtitle"><strong>What matters most</strong> to you today?</p>
      <input type="text" class="overlay-input" id="morning-intention" placeholder="What I'm giving my attention to..." autofocus />
      <p class="input-hint" id="input-hint"></p>
      <label class="overlay-label">Break it into small steps</label>
      <div id="micro-actions-container">
        <input type="text" class="overlay-input" placeholder="Step 1..." data-index="0" />
      </div>
      <button class="overlay-button overlay-button-secondary overlay-button-small" id="add-step-button">+ Add step</button>
      <button class="overlay-button" id="morning-submit" data-text="Lock it in" disabled>Lock it in (${Timing.BUTTON_DELAY_SECONDS})</button>
      <p class="overlay-footer">Be the architect of your day.</p>
    </div>
  `;

  const input = container.querySelector('#morning-intention');
  const microContainer = container.querySelector('#micro-actions-container');
  const addStepButton = container.querySelector('#add-step-button');
  const button = container.querySelector('#morning-submit');
  const inputHint = container.querySelector('#input-hint');
  let stepCount = 1;

  function showInputHint(message) {
    inputHint.textContent = message;
    inputHint.classList.add('visible');
    setTimeout(() => inputHint.classList.remove('visible'), 2000);
  }

  function getMicroInputs() {
    return microContainer.querySelectorAll('input');
  }

  function validateForm() {
    const hasIntention = input.value.trim().length > 0;
    const microInputs = getMicroInputs();
    const hasAtLeastOneStep = Array.from(microInputs).some(i => i.value.trim().length > 0);
    const isCounting = button.dataset.counting === 'true';
    button.disabled = !hasIntention || !hasAtLeastOneStep || isCounting;
  }

  function addStepInput() {
    stepCount++;
    const newInput = document.createElement('input');
    newInput.type = 'text';
    newInput.className = 'overlay-input';
    newInput.placeholder = `Step ${stepCount}...`;
    newInput.dataset.index = stepCount - 1;
    newInput.addEventListener('input', validateForm);
    microContainer.appendChild(newInput);
    newInput.focus();
  }

  setupButtonDelay(button);

  input.addEventListener('input', () => {
    const forbidden = /[,;.]/g;
    if (forbidden.test(input.value)) {
      input.value = input.value.replace(forbidden, '');
      showInputHint("Just one thing. That's the magic.");
    }
    validateForm();
  });

  // Add input listener to initial step
  getMicroInputs()[0].addEventListener('input', validateForm);

  addStepButton.addEventListener('click', addStepInput);

  button.addEventListener('click', async () => {
    const intention = input.value.trim();
    if (!intention) return;
    const microActions = Array.from(getMicroInputs()).map(i => i.value.trim()).filter(t => t.length > 0);
    if (microActions.length === 0) return;
    button.disabled = true;
    button.textContent = 'Locking in...';
    const response = await sendToBackground(MessageTypes.SET_MORNING_INTENTION, { intention, microActions });
    if (response?.success) onClose();
    else {
      button.disabled = false;
      button.textContent = 'Lock it in';
    }
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !button.disabled && input.value.trim()) button.click();
  });

  // Focus input after a short delay (autofocus doesn't work in Shadow DOM)
  setTimeout(() => input.focus(), 100);

  return container;
}

function createWeekendCheckinOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';
  const dayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });

  container.innerHTML = `
    <div class="overlay-card overlay-card-weekend">
      <h1 class="overlay-title">Happy ${dayName}</h1>
      <p class="overlay-subtitle"><strong>What's the one thing</strong> you want to accomplish for yourself today?</p>
      <input type="text" class="overlay-input" id="morning-intention" placeholder="e.g., Organize the garage, finish my side project..." autofocus />
      <p class="input-hint" id="input-hint"></p>
      <label class="overlay-label">Break it down into small steps (optional)</label>
      <div id="micro-actions-container">
        <input type="text" class="overlay-input" placeholder="First step..." data-index="0" />
        <input type="text" class="overlay-input" placeholder="Next step..." data-index="1" />
        <input type="text" class="overlay-input" placeholder="Final step..." data-index="2" />
      </div>
      <button class="overlay-button" id="morning-submit" data-text="Let's make it happen" disabled>Let's make it happen (${Timing.BUTTON_DELAY_SECONDS})</button>
      <p class="overlay-footer">Your weekend. Your pace. One thing at a time.</p>
    </div>
  `;

  const input = container.querySelector('#morning-intention');
  const microInputs = container.querySelectorAll('#micro-actions-container input');
  const button = container.querySelector('#morning-submit');
  const inputHint = container.querySelector('#input-hint');

  function showInputHint(message) {
    inputHint.textContent = message;
    inputHint.classList.add('visible');
    setTimeout(() => inputHint.classList.remove('visible'), 2000);
  }

  setupButtonDelay(button);

  input.addEventListener('input', () => {
    const forbidden = /[,;.]/g;
    if (forbidden.test(input.value)) {
      input.value = input.value.replace(forbidden, '');
      showInputHint('Just one thing. Keep it simple.');
    }
    const hasInput = input.value.trim().length > 0;
    const isCounting = button.dataset.counting === 'true';
    button.disabled = !hasInput || isCounting;
  });

  button.addEventListener('click', async () => {
    const intention = input.value.trim();
    if (!intention) return;
    const microActions = Array.from(microInputs).map(i => i.value.trim()).filter(t => t.length > 0);
    button.disabled = true;
    button.textContent = 'Setting your weekend goal...';
    const response = await sendToBackground(MessageTypes.SET_MORNING_INTENTION, { intention, microActions });
    if (response?.success) onClose();
    else {
      button.disabled = false;
      button.textContent = "Let's make it happen";
    }
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !button.disabled && input.value.trim()) button.click();
  });

  // Focus input after a short delay (autofocus doesn't work in Shadow DOM)
  setTimeout(() => input.focus(), 100);

  return container;
}

function createLogoffRitualOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';
  const bedtime = data.settings?.bedtime || '22:30';
  const [h, m] = bedtime.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const displayHours = h % 12 || 12;
  const bedtimeDisplay = `${displayHours}:${m.toString().padStart(2, '0')} ${period}`;

  container.innerHTML = `
    <div class="overlay-card">
      <h1 class="overlay-title">Time to log off</h1>
      <p class="overlay-subtitle">Work day complete. What's the <strong class="text-accent">one thing</strong> you want to do for yourself this evening?</p>
      <label class="overlay-label">Your evening intention</label>
      <input type="text" class="overlay-input" id="evening-task" placeholder="e.g., Work on my side project for 30 min" autofocus />
      <label class="overlay-label">Break it down into tiny steps (optional)</label>
      <div id="micro-actions-container">
        <input type="text" class="overlay-input" placeholder="First tiny step..." data-index="0" />
        <input type="text" class="overlay-input" placeholder="Next step..." data-index="1" />
        <input type="text" class="overlay-input" placeholder="Final step..." data-index="2" />
      </div>
      <button class="overlay-button" id="logoff-submit" data-text="Start my evening" disabled>Start my evening (${Timing.BUTTON_DELAY_SECONDS})</button>
      <p class="text-muted mt-16" style="font-size: 12px;">I'll gently remind you until bedtime at ${bedtimeDisplay}.</p>
    </div>
  `;

  const taskInput = container.querySelector('#evening-task');
  const microInputs = container.querySelectorAll('#micro-actions-container input');
  const button = container.querySelector('#logoff-submit');

  setupButtonDelay(button);

  taskInput.addEventListener('input', () => {
    const hasInput = taskInput.value.trim().length > 0;
    const isCounting = button.dataset.counting === 'true';
    button.disabled = !hasInput || isCounting;
  });

  button.addEventListener('click', async () => {
    const eveningTask = taskInput.value.trim();
    if (!eveningTask) return;
    const microActions = Array.from(microInputs).map(i => i.value.trim()).filter(t => t.length > 0);
    button.disabled = true;
    button.textContent = 'Starting evening mode...';
    const response = await sendToBackground(MessageTypes.COMPLETE_LOGOFF, { eveningTask, microActions });
    if (response?.success) onClose();
    else {
      button.disabled = false;
      button.textContent = 'Start my evening';
    }
  });

  // Focus input after a short delay
  setTimeout(() => taskInput.focus(), 100);

  return container;
}

function createEveningPromptOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';
  const today = data.today || {};
  const eveningTask = today.eveningTask || 'your evening intention';
  const microActions = today.microActions || [];

  container.innerHTML = `
    <div class="overlay-card">
      <h1 class="overlay-title">Gentle reminder</h1>
      <p class="overlay-subtitle">You wanted to: <strong class="text-accent">${escapeHtml(eveningTask)}</strong></p>
      ${microActions.length > 0 ? `
        <ul class="micro-actions-list">
          ${microActions.map((action, index) => `
            <li class="micro-action-item">
              <input type="checkbox" class="micro-action-checkbox" id="action-${index}" ${action.done ? 'checked' : ''} data-index="${index}" />
              <label for="action-${index}" class="micro-action-text ${action.done ? 'done' : ''}">${escapeHtml(action.text)}</label>
            </li>
          `).join('')}
        </ul>
      ` : ''}
      <div style="display: flex; gap: 12px; margin-top: 24px;">
        <button class="overlay-button" id="did-it-button" style="flex: 1;">I did it ✓</button>
        <button class="overlay-button overlay-button-secondary" id="dismiss-button" style="flex: 1;">Not yet</button>
      </div>
      <p class="text-muted mt-16" style="font-size: 12px;">Honor system. I trust you.</p>
    </div>
  `;

  const didItButton = container.querySelector('#did-it-button');
  const dismissButton = container.querySelector('#dismiss-button');
  const checkboxes = container.querySelectorAll('.micro-action-checkbox');

  checkboxes.forEach(checkbox => {
    checkbox.addEventListener('change', async () => {
      const index = parseInt(checkbox.dataset.index);
      const label = checkbox.nextElementSibling;
      label.classList.toggle('done', checkbox.checked);
      await sendToBackground(MessageTypes.COMPLETE_MICRO_ACTION, { index, done: checkbox.checked });
    });
  });

  didItButton.addEventListener('click', async () => {
    // Use for...of to properly await each micro-action save before continuing
    for (const [idx, cb] of Array.from(checkboxes).entries()) {
      if (!cb.checked) {
        cb.checked = true;
        cb.nextElementSibling.classList.add('done');
        await sendToBackground(MessageTypes.COMPLETE_MICRO_ACTION, { index: idx, done: true });
      }
    }
    didItButton.textContent = 'Well done! 🌟';
    didItButton.disabled = true;
    setTimeout(onClose, 1000);
  });

  dismissButton.addEventListener('click', async () => {
    await sendToBackground(MessageTypes.DISMISS_PROMPT);
    onClose();
  });

  return container;
}

function createTiredBrainOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';

  container.innerHTML = `
    <div class="overlay-card">
      <h1 class="overlay-title">Your brain might be tired</h1>
      <p class="overlay-subtitle">You've dismissed the reminder a few times. That's okay.<br>Let's take a breath together.</p>
      <div class="breathing-circle" id="breathing-circle"></div>
      <p class="breathing-text" id="breathing-text">Breathe in...</p>
      <div id="breathing-controls">
        <button class="overlay-button" id="continue-button" data-text="I'm ready to continue" disabled>I'm ready to continue (${Timing.BUTTON_DELAY_SECONDS})</button>
        <button class="overlay-button overlay-button-secondary mt-16" id="rest-button">Actually, I'll rest instead</button>
      </div>
      <p class="text-muted mt-24" style="font-size: 12px;">No judgment. Just a pause.</p>
    </div>
  `;

  const breathingText = container.querySelector('#breathing-text');
  const continueButton = container.querySelector('#continue-button');
  const restButton = container.querySelector('#rest-button');

  // Breathing animation
  const phases = ['Breathe in...', 'Hold...', 'Breathe out...', 'Hold...'];
  let phase = 0;
  const breathingInterval = setInterval(() => {
    phase = (phase + 1) % phases.length;
    breathingText.textContent = phases[phase];
  }, 4000);

  setupButtonDelay(continueButton, () => true);

  continueButton.addEventListener('click', () => {
    clearInterval(breathingInterval);
    onClose();
  });

  restButton.addEventListener('click', () => {
    clearInterval(breathingInterval);
    container.querySelector('.overlay-card').innerHTML = `
      <h1 class="overlay-title">Rest well</h1>
      <p class="overlay-subtitle">Tomorrow is a fresh start.<br>The work will wait for a rested you.</p>
      <p class="whisper-message">"Almost everything will work again if you unplug it for a few minutes, including you."</p>
      <p class="text-muted">— Anne Lamott</p>
    `;
    setTimeout(onClose, 4000);
  });

  return container;
}

// Bedtime PiP and overlay functions
async function tryOpenBedtimePiP(data, onClose) {
  // Check if Document PiP is supported
  if (!('documentPictureInPicture' in window)) {
    return false;
  }

  try {
    const pipWindow = await window.documentPictureInPicture.requestWindow({
      width: 320,
      height: 180
    });

    // Add styles
    const style = document.createElement('style');
    style.textContent = `
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body {
        background: rgb(26, 26, 46);
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        color: #ffffff;
        height: 100vh;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        padding: 16px;
      }
      .time { font-size: 48px; font-weight: 300; color: #c9a87c; letter-spacing: 2px; }
      .message { font-size: 14px; color: rgba(255, 255, 255, 0.7); margin-top: 8px; line-height: 1.4; }
      .button {
        margin-top: 16px; background: #c9a87c; color: rgb(26, 26, 46);
        border: none; border-radius: 6px; padding: 8px 16px;
        font-size: 12px; font-weight: 500; cursor: pointer;
      }
      .button:hover { background: #d4b78a; }
    `;
    pipWindow.document.head.appendChild(style);

    // Format current time
    const now = new Date();
    const hours = now.getHours() % 12 || 12;
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const period = now.getHours() >= 12 ? 'PM' : 'AM';
    const isAfterMidnight = now.getHours() < 5;

    // Create content
    const container = document.createElement('div');
    container.innerHTML = `
      <div class="time">${hours}:${minutes} ${period}</div>
      <div class="message">
        ${isAfterMidnight
          ? "It's past midnight.<br>Tomorrow's waiting for a rested you."
          : "Bedtime.<br>The screen will be here tomorrow."}
      </div>
      <button class="button">I'm heading to bed</button>
    `;

    const button = container.querySelector('.button');

    // Update time every minute
    const timeUpdateInterval = setInterval(() => {
      const now = new Date();
      const h = now.getHours() % 12 || 12;
      const m = now.getMinutes().toString().padStart(2, '0');
      const p = now.getHours() >= 12 ? 'PM' : 'AM';
      const timeEl = pipWindow.document.querySelector('.time');
      if (timeEl) timeEl.textContent = `${h}:${m} ${p}`;
    }, 60000);

    button.addEventListener('click', async () => {
      clearInterval(timeUpdateInterval);
      await sendToBackground(MessageTypes.ACKNOWLEDGE_BEDTIME);
      pipWindow.close();
      onClose();
    });

    // Clear interval when PiP window is closed
    pipWindow.addEventListener('pagehide', () => {
      clearInterval(timeUpdateInterval);
    });

    pipWindow.document.body.appendChild(container);

    return true;
  } catch (error) {
    console.warn('Failed to open PiP:', error);
    return false;
  }
}

function createBedtimeOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';

  const now = new Date();
  const hours = now.getHours() % 12 || 12;
  const minutes = now.getMinutes().toString().padStart(2, '0');
  const period = now.getHours() >= 12 ? 'PM' : 'AM';
  const isAfterMidnight = now.getHours() < 5;

  container.innerHTML = `
    <div class="overlay-card">
      <div class="time-display">${hours}:${minutes} ${period}</div>
      <h1 class="overlay-title">${isAfterMidnight ? "It's past midnight" : "Bedtime"}</h1>
      <p class="overlay-subtitle">
        ${isAfterMidnight
          ? "Tomorrow's waiting for a rested you."
          : "The screen will be here tomorrow."}
      </p>
      <p class="whisper-message">"Almost everything will work again if you unplug it for a few minutes, including you."</p>
      <p class="text-muted">— Anne Lamott</p>
      <button class="overlay-button" id="bedtime-button" data-text="I'm heading to bed" disabled>
        I'm heading to bed (${Timing.BUTTON_DELAY_SECONDS})
      </button>
    </div>
  `;

  const button = container.querySelector('#bedtime-button');
  setupButtonDelay(button, () => true);

  button.addEventListener('click', async () => {
    await sendToBackground(MessageTypes.ACKNOWLEDGE_BEDTIME);
    onClose();
  });

  return container;
}

// Activity picker component for rest days
function createActivityPicker(preselected) {
  const container = document.createElement('div');
  container.className = 'activity-picker';

  const categoryNames = {
    detachment: 'Detachment',
    relaxation: 'Relaxation',
    mastery: 'Mastery',
    control: 'Control'
  };

  const categoryDescriptions = {
    detachment: 'Mental break from work',
    relaxation: 'Calming, low-energy',
    mastery: 'Learning & challenge',
    control: 'Your choice, your pace'
  };

  // Build all activities with preselection
  let html = '';
  for (const [category, activities] of Object.entries(RestActivities)) {
    html += `
      <div class="activity-category">
        <div class="activity-category-header">
          <span class="activity-category-name">${categoryNames[category]}</span>
          <span class="activity-category-desc">${categoryDescriptions[category]}</span>
        </div>
        <div class="activity-options">
    `;
    activities.forEach((activity, index) => {
      const isPreselected = preselected.some(p => p.text === activity);
      html += `
        <label class="activity-option ${isPreselected ? 'selected' : ''}">
          <input type="checkbox" data-category="${category}" ${isPreselected ? 'checked' : ''} />
          <span class="activity-text">${escapeHtml(activity)}</span>
        </label>
      `;
    });
    html += '</div></div>';
  }

  container.innerHTML = html;

  // Add click handlers to toggle selection
  container.querySelectorAll('.activity-option input').forEach(input => {
    input.addEventListener('change', () => {
      input.closest('.activity-option').classList.toggle('selected', input.checked);
    });
  });

  return container;
}

// Get selected activities from picker
function getSelectedActivities(picker) {
  const selected = [];
  picker.querySelectorAll('.activity-option input:checked').forEach(input => {
    const text = input.nextElementSibling.textContent;
    selected.push({ text, done: false });
  });
  return selected;
}

// Rest Day Morning Overlay
function createRestDayMorningOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';
  const preselected = getPreselectedActivities();

  container.innerHTML = `
    <div class="overlay-card overlay-card-rest">
      <h1 class="overlay-title">Good morning</h1>
      <p class="overlay-subtitle">What's calling to you today?</p>
      <input type="text" class="overlay-input" id="rest-intention-1" placeholder="Rest, or one small thing..." autofocus />
      <input type="text" class="overlay-input hidden" id="rest-intention-2" placeholder="One more thing (optional)..." />
      <p class="input-hint" id="input-hint"></p>
      <div id="rest-choice-container">
        <button class="overlay-button overlay-button-rest" id="just-rest-button">Just rest</button>
        <div id="activity-picker-container" class="hidden"></div>
        <button class="overlay-button overlay-button-secondary hidden" id="back-button">← Set a task instead</button>
      </div>
      <label class="overlay-label hidden" id="micro-label">Break it down into small steps (optional)</label>
      <div id="micro-actions-container" class="hidden">
        <input type="text" class="overlay-input" placeholder="First step..." data-index="0" />
        <input type="text" class="overlay-input" placeholder="Next step..." data-index="1" />
        <input type="text" class="overlay-input" placeholder="Final step..." data-index="2" />
      </div>
      <button class="overlay-button hidden" id="rest-submit" data-text="Let's go" disabled>Let's go (${Timing.BUTTON_DELAY_SECONDS})</button>
      <p class="overlay-footer">No rush. No pressure.</p>
    </div>
  `;

  const input1 = container.querySelector('#rest-intention-1');
  const input2 = container.querySelector('#rest-intention-2');
  const justRestButton = container.querySelector('#just-rest-button');
  const activityPickerContainer = container.querySelector('#activity-picker-container');
  const backButton = container.querySelector('#back-button');
  const microLabel = container.querySelector('#micro-label');
  const microContainer = container.querySelector('#micro-actions-container');
  const submitButton = container.querySelector('#rest-submit');
  const inputHint = container.querySelector('#input-hint');

  let activityPicker = null;
  let mode = 'initial'; // 'initial', 'custom', 'rest'

  function showInputHint(message) {
    inputHint.textContent = message;
    inputHint.classList.add('visible');
    setTimeout(() => inputHint.classList.remove('visible'), 2000);
  }

  // Reset to initial state
  function resetToInitial() {
    mode = 'initial';
    // Clear activity picker
    if (activityPicker) {
      activityPicker.remove();
      activityPicker = null;
    }
    // Show initial elements
    input1.classList.remove('hidden');
    input1.value = '';
    input2.value = '';
    justRestButton.classList.remove('hidden');
    // Hide rest mode elements
    input2.classList.add('hidden');
    activityPickerContainer.classList.add('hidden');
    backButton.classList.add('hidden');
    microLabel.classList.add('hidden');
    microContainer.classList.add('hidden');
    submitButton.classList.add('hidden');
    // Reset button state
    setupButtonDelay(submitButton);
    setTimeout(() => input1.focus(), 100);
  }

  // When user types custom goal
  input1.addEventListener('input', () => {
    const hasInput = input1.value.trim().length > 0;
    if (hasInput && mode !== 'custom') {
      mode = 'custom';
      justRestButton.classList.add('hidden');
      activityPickerContainer.classList.add('hidden');
      input2.classList.remove('hidden');
      microLabel.classList.remove('hidden');
      microContainer.classList.remove('hidden');
      submitButton.classList.remove('hidden');
    } else if (!hasInput && mode === 'custom') {
      mode = 'initial';
      justRestButton.classList.remove('hidden');
      input2.classList.add('hidden');
      microLabel.classList.add('hidden');
      microContainer.classList.add('hidden');
      submitButton.classList.add('hidden');
    }
    const isCounting = submitButton.dataset.counting === 'true';
    submitButton.disabled = !hasInput || isCounting;
  });

  // Just rest button - show activity picker
  justRestButton.addEventListener('click', () => {
    mode = 'rest';
    justRestButton.classList.add('hidden');
    input1.classList.add('hidden');
    input2.classList.add('hidden');
    activityPickerContainer.classList.remove('hidden');
    backButton.classList.remove('hidden');

    activityPicker = createActivityPicker(preselected);
    activityPickerContainer.appendChild(activityPicker);

    submitButton.classList.remove('hidden');
    submitButton.textContent = 'Start resting';
    submitButton.dataset.text = 'Start resting';
    setupButtonDelay(submitButton, () => true);
  });

  // Back button - return to task input
  backButton.addEventListener('click', resetToInitial);

  setupButtonDelay(submitButton);

  submitButton.addEventListener('click', async () => {
    submitButton.disabled = true;

    try {
      if (mode === 'rest') {
        // Use selected activities as micro-actions
        const selectedActivities = activityPicker ? getSelectedActivities(activityPicker) : [];
        const microActions = selectedActivities.map(a => a.text);
        submitButton.textContent = 'Starting your rest day...';

        const response = await sendToBackground('SET_REST_DAY_INTENTION', {
          intention: 'Rest & recover',
          microActions,
          timeBlock: 'morning'
        });
        if (response?.success) {
          onClose();
        } else {
          console.error('95459: Failed to set rest day intention:', response);
          submitButton.textContent = 'Try again';
          submitButton.disabled = false;
        }
      } else {
        // Custom goals (up to 2 tasks)
        const intention1 = input1.value.trim();
        const intention2 = input2.value.trim();
        if (!intention1) {
          submitButton.disabled = false;
          return;
        }

        // Combine intentions - first is primary, second is added if present
        const intentions = [intention1];
        if (intention2) intentions.push(intention2);
        const intentionText = intentions.join(' + ');

        const microInputs = microContainer.querySelectorAll('input');
        const microActions = Array.from(microInputs).map(i => i.value.trim()).filter(t => t.length > 0);
        submitButton.textContent = 'Setting your goal...';

        const response = await sendToBackground('SET_REST_DAY_INTENTION', {
          intention: intentionText,
          intentions, // Array of individual intentions
          microActions,
          timeBlock: 'morning'
        });
        if (response?.success) {
          onClose();
        } else {
          console.error('95459: Failed to set rest day intention:', response);
          submitButton.textContent = 'Try again';
          submitButton.disabled = false;
        }
      }
    } catch (error) {
      console.error('95459: Error setting rest day intention:', error);
      submitButton.textContent = 'Try again';
      submitButton.disabled = false;
    }
  });

  setTimeout(() => input1.focus(), 100);
  return container;
}

// Rest Day Afternoon Overlay
function createRestDayAfternoonOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';
  const preselected = getPreselectedActivities();

  container.innerHTML = `
    <div class="overlay-card overlay-card-rest">
      <h1 class="overlay-title">Good afternoon</h1>
      <p class="overlay-subtitle">How would you like to spend your afternoon?</p>
      <input type="text" class="overlay-input" id="rest-intention-1" placeholder="Rest, or one small thing..." autofocus />
      <input type="text" class="overlay-input hidden" id="rest-intention-2" placeholder="One more thing (optional)..." />
      <p class="input-hint" id="input-hint"></p>
      <div id="rest-choice-container">
        <button class="overlay-button overlay-button-rest" id="just-rest-button">Just rest</button>
        <div id="activity-picker-container" class="hidden"></div>
        <button class="overlay-button overlay-button-secondary hidden" id="back-button">← Set a task instead</button>
      </div>
      <label class="overlay-label hidden" id="micro-label">Break it down into small steps (optional)</label>
      <div id="micro-actions-container" class="hidden">
        <input type="text" class="overlay-input" placeholder="First step..." data-index="0" />
        <input type="text" class="overlay-input" placeholder="Next step..." data-index="1" />
        <input type="text" class="overlay-input" placeholder="Final step..." data-index="2" />
      </div>
      <button class="overlay-button hidden" id="rest-submit" data-text="Let's go" disabled>Let's go (${Timing.BUTTON_DELAY_SECONDS})</button>
      <p class="overlay-footer">Your afternoon. Your pace.</p>
    </div>
  `;

  const input1 = container.querySelector('#rest-intention-1');
  const input2 = container.querySelector('#rest-intention-2');
  const justRestButton = container.querySelector('#just-rest-button');
  const activityPickerContainer = container.querySelector('#activity-picker-container');
  const backButton = container.querySelector('#back-button');
  const microLabel = container.querySelector('#micro-label');
  const microContainer = container.querySelector('#micro-actions-container');
  const submitButton = container.querySelector('#rest-submit');
  const inputHint = container.querySelector('#input-hint');

  let activityPicker = null;
  let mode = 'initial';

  function showInputHint(message) {
    inputHint.textContent = message;
    inputHint.classList.add('visible');
    setTimeout(() => inputHint.classList.remove('visible'), 2000);
  }

  // Reset to initial state
  function resetToInitial() {
    mode = 'initial';
    if (activityPicker) {
      activityPicker.remove();
      activityPicker = null;
    }
    input1.classList.remove('hidden');
    input1.value = '';
    input2.value = '';
    justRestButton.classList.remove('hidden');
    input2.classList.add('hidden');
    activityPickerContainer.classList.add('hidden');
    backButton.classList.add('hidden');
    microLabel.classList.add('hidden');
    microContainer.classList.add('hidden');
    submitButton.classList.add('hidden');
    setupButtonDelay(submitButton);
    setTimeout(() => input1.focus(), 100);
  }

  input1.addEventListener('input', () => {
    const hasInput = input1.value.trim().length > 0;
    if (hasInput && mode !== 'custom') {
      mode = 'custom';
      justRestButton.classList.add('hidden');
      activityPickerContainer.classList.add('hidden');
      input2.classList.remove('hidden');
      microLabel.classList.remove('hidden');
      microContainer.classList.remove('hidden');
      submitButton.classList.remove('hidden');
    } else if (!hasInput && mode === 'custom') {
      mode = 'initial';
      justRestButton.classList.remove('hidden');
      input2.classList.add('hidden');
      microLabel.classList.add('hidden');
      microContainer.classList.add('hidden');
      submitButton.classList.add('hidden');
    }
    const isCounting = submitButton.dataset.counting === 'true';
    submitButton.disabled = !hasInput || isCounting;
  });

  justRestButton.addEventListener('click', () => {
    mode = 'rest';
    justRestButton.classList.add('hidden');
    input1.classList.add('hidden');
    input2.classList.add('hidden');
    activityPickerContainer.classList.remove('hidden');
    backButton.classList.remove('hidden');

    activityPicker = createActivityPicker(preselected);
    activityPickerContainer.appendChild(activityPicker);

    submitButton.classList.remove('hidden');
    submitButton.textContent = 'Start resting';
    submitButton.dataset.text = 'Start resting';
    setupButtonDelay(submitButton, () => true);
  });

  backButton.addEventListener('click', resetToInitial);

  setupButtonDelay(submitButton);

  submitButton.addEventListener('click', async () => {
    submitButton.disabled = true;

    try {
      if (mode === 'rest') {
        const selectedActivities = activityPicker ? getSelectedActivities(activityPicker) : [];
        const microActions = selectedActivities.map(a => a.text);
        submitButton.textContent = 'Starting your afternoon...';

        const response = await sendToBackground('SET_REST_DAY_INTENTION', {
          intention: 'Rest & recover',
          microActions,
          timeBlock: 'afternoon'
        });
        if (response?.success) {
          onClose();
        } else {
          console.error('95459: Failed to set rest day intention:', response);
          submitButton.textContent = 'Try again';
          submitButton.disabled = false;
        }
      } else {
        const intention1 = input1.value.trim();
        const intention2 = input2.value.trim();
        if (!intention1) {
          submitButton.disabled = false;
          return;
        }

        const intentions = [intention1];
        if (intention2) intentions.push(intention2);
        const intentionText = intentions.join(' + ');

        const microInputs = microContainer.querySelectorAll('input');
        const microActions = Array.from(microInputs).map(i => i.value.trim()).filter(t => t.length > 0);
        submitButton.textContent = 'Setting your goal...';

        const response = await sendToBackground('SET_REST_DAY_INTENTION', {
          intention: intentionText,
          intentions,
          microActions,
          timeBlock: 'afternoon'
        });
        if (response?.success) {
          onClose();
        } else {
          console.error('95459: Failed to set rest day intention:', response);
          submitButton.textContent = 'Try again';
          submitButton.disabled = false;
        }
      }
    } catch (error) {
      console.error('95459: Error setting rest day intention:', error);
      submitButton.textContent = 'Try again';
      submitButton.disabled = false;
    }
  });

  setTimeout(() => input1.focus(), 100);
  return container;
}

// Rest Day Evening Overlay
function createRestDayEveningOverlay(data, onClose) {
  const container = document.createElement('div');
  container.className = 'overlay-backdrop';
  const preselected = getPreselectedActivities();

  container.innerHTML = `
    <div class="overlay-card overlay-card-rest">
      <h1 class="overlay-title">Winding down</h1>
      <p class="overlay-subtitle">How would you like to spend your evening?</p>
      <input type="text" class="overlay-input" id="rest-intention-1" placeholder="Rest and recharge..." autofocus />
      <input type="text" class="overlay-input hidden" id="rest-intention-2" placeholder="One more thing (optional)..." />
      <p class="input-hint" id="input-hint"></p>
      <div id="rest-choice-container">
        <button class="overlay-button overlay-button-rest" id="just-rest-button">I'll rest</button>
        <div id="activity-picker-container" class="hidden"></div>
        <button class="overlay-button overlay-button-secondary hidden" id="back-button">← Set a task instead</button>
      </div>
      <label class="overlay-label hidden" id="micro-label">Break it down into small steps (optional)</label>
      <div id="micro-actions-container" class="hidden">
        <input type="text" class="overlay-input" placeholder="First step..." data-index="0" />
        <input type="text" class="overlay-input" placeholder="Next step..." data-index="1" />
        <input type="text" class="overlay-input" placeholder="Final step..." data-index="2" />
      </div>
      <button class="overlay-button hidden" id="rest-submit" data-text="Let's go" disabled>Let's go (${Timing.BUTTON_DELAY_SECONDS})</button>
      <p class="overlay-footer">Your time. No obligations.</p>
    </div>
  `;

  const input1 = container.querySelector('#rest-intention-1');
  const input2 = container.querySelector('#rest-intention-2');
  const justRestButton = container.querySelector('#just-rest-button');
  const activityPickerContainer = container.querySelector('#activity-picker-container');
  const backButton = container.querySelector('#back-button');
  const microLabel = container.querySelector('#micro-label');
  const microContainer = container.querySelector('#micro-actions-container');
  const submitButton = container.querySelector('#rest-submit');
  const inputHint = container.querySelector('#input-hint');

  let activityPicker = null;
  let mode = 'initial';

  function showInputHint(message) {
    inputHint.textContent = message;
    inputHint.classList.add('visible');
    setTimeout(() => inputHint.classList.remove('visible'), 2000);
  }

  // Reset to initial state
  function resetToInitial() {
    mode = 'initial';
    if (activityPicker) {
      activityPicker.remove();
      activityPicker = null;
    }
    input1.classList.remove('hidden');
    input1.value = '';
    input2.value = '';
    justRestButton.classList.remove('hidden');
    input2.classList.add('hidden');
    activityPickerContainer.classList.add('hidden');
    backButton.classList.add('hidden');
    microLabel.classList.add('hidden');
    microContainer.classList.add('hidden');
    submitButton.classList.add('hidden');
    setupButtonDelay(submitButton);
    setTimeout(() => input1.focus(), 100);
  }

  input1.addEventListener('input', () => {
    const hasInput = input1.value.trim().length > 0;
    if (hasInput && mode !== 'custom') {
      mode = 'custom';
      justRestButton.classList.add('hidden');
      activityPickerContainer.classList.add('hidden');
      input2.classList.remove('hidden');
      microLabel.classList.remove('hidden');
      microContainer.classList.remove('hidden');
      submitButton.classList.remove('hidden');
    } else if (!hasInput && mode === 'custom') {
      mode = 'initial';
      justRestButton.classList.remove('hidden');
      input2.classList.add('hidden');
      microLabel.classList.add('hidden');
      microContainer.classList.add('hidden');
      submitButton.classList.add('hidden');
    }
    const isCounting = submitButton.dataset.counting === 'true';
    submitButton.disabled = !hasInput || isCounting;
  });

  justRestButton.addEventListener('click', () => {
    mode = 'rest';
    justRestButton.classList.add('hidden');
    input1.classList.add('hidden');
    input2.classList.add('hidden');
    activityPickerContainer.classList.remove('hidden');
    backButton.classList.remove('hidden');

    activityPicker = createActivityPicker(preselected);
    activityPickerContainer.appendChild(activityPicker);

    submitButton.classList.remove('hidden');
    submitButton.textContent = 'Start resting';
    submitButton.dataset.text = 'Start resting';
    setupButtonDelay(submitButton, () => true);
  });

  backButton.addEventListener('click', resetToInitial);

  setupButtonDelay(submitButton);

  submitButton.addEventListener('click', async () => {
    submitButton.disabled = true;

    try {
      if (mode === 'rest') {
        const selectedActivities = activityPicker ? getSelectedActivities(activityPicker) : [];
        const microActions = selectedActivities.map(a => a.text);
        submitButton.textContent = 'Starting your evening...';

        const response = await sendToBackground('SET_REST_DAY_INTENTION', {
          intention: 'Rest & recover',
          microActions,
          timeBlock: 'evening'
        });
        if (response?.success) {
          onClose();
        } else {
          console.error('95459: Failed to set rest day intention:', response);
          submitButton.textContent = 'Try again';
          submitButton.disabled = false;
        }
      } else {
        const intention1 = input1.value.trim();
        const intention2 = input2.value.trim();
        if (!intention1) {
          submitButton.disabled = false;
          return;
        }

        const intentions = [intention1];
        if (intention2) intentions.push(intention2);
        const intentionText = intentions.join(' + ');

        const microInputs = microContainer.querySelectorAll('input');
        const microActions = Array.from(microInputs).map(i => i.value.trim()).filter(t => t.length > 0);
        submitButton.textContent = 'Setting your goal...';

        const response = await sendToBackground('SET_REST_DAY_INTENTION', {
          intention: intentionText,
          intentions,
          microActions,
          timeBlock: 'evening'
        });
        if (response?.success) {
          onClose();
        } else {
          console.error('95459: Failed to set rest day intention:', response);
          submitButton.textContent = 'Try again';
          submitButton.disabled = false;
        }
      }
    } catch (error) {
      console.error('95459: Error setting rest day intention:', error);
      submitButton.textContent = 'Try again';
      submitButton.disabled = false;
    }
  });

  setTimeout(() => input1.focus(), 100);
  return container;
}

// Main initialization
const overlayManager = new OverlayManager();
const floatingBubble = new FloatingBubble();
let currentState = null;

async function initialize() {
  console.log('95459 content script loaded');

  // Retry a few times in case service worker is still starting
  let response = null;
  let attempts = 0;
  const maxAttempts = 3;

  while (!response && attempts < maxAttempts) {
    attempts++;
    response = await sendToBackground(MessageTypes.GET_STATE);
    if (!response && attempts < maxAttempts) {
      console.log(`95459: Waiting for background (attempt ${attempts}/${maxAttempts})...`);
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }

  if (response) {
    console.log('95459: Got state:', response.state);
    currentState = response.state;
    await handleStateChange(response.state, response);
  } else {
    console.warn('95459: Failed to get state from background after', maxAttempts, 'attempts');
  }
}

async function handleStateChange(newState, data = {}) {
  console.log('95459: handleStateChange ->', newState);
  currentState = newState;

  // States that show overlays
  const overlayStates = [
    States.MORNING_PENDING,
    States.LOGOFF_PENDING,
    States.BEDTIME,
    States.REST_MORNING_PENDING,
    States.REST_AFTERNOON_PENDING,
    States.REST_EVENING_PENDING
  ];

  // Show overlays based on state
  if (newState === States.MORNING_PENDING) {
    console.log('95459: Showing morning check-in overlay');
    await showOverlay(OverlayTypes.MORNING_CHECKIN, data);
  } else if (newState === States.LOGOFF_PENDING) {
    console.log('95459: Showing logoff ritual overlay');
    await showOverlay(OverlayTypes.LOGOFF_RITUAL, data);
  } else if (newState === States.BEDTIME) {
    console.log('95459: Showing bedtime overlay');
    await showOverlay(OverlayTypes.BEDTIME_PIP, data);
  } else if (newState === States.REST_MORNING_PENDING) {
    console.log('95459: Showing rest day morning overlay');
    await showOverlay(OverlayTypes.REST_MORNING, data);
  } else if (newState === States.REST_AFTERNOON_PENDING) {
    console.log('95459: Showing rest day afternoon overlay');
    await showOverlay(OverlayTypes.REST_AFTERNOON, data);
  } else if (newState === States.REST_EVENING_PENDING) {
    console.log('95459: Showing rest day evening overlay');
    await showOverlay(OverlayTypes.REST_EVENING, data);
  } else {
    // Hide overlay for non-overlay states (e.g., WORK_HOURS, REST_ACTIVE)
    console.log('95459: Hiding overlay for state:', newState);
    overlayManager.hide();
  }

  // Handle floating bubble for evening/rest active states
  if (newState === States.EVENING_ACTIVE || newState === States.REST_ACTIVE) {
    const today = data.today || await sendToBackground(MessageTypes.GET_TODAY_DATA);
    await floatingBubble.initialize(today);
    floatingBubble.show();
  } else {
    floatingBubble.hide();
  }
}

async function showOverlay(overlayType, data = {}) {
  console.log('95459: showOverlay called with type:', overlayType);
  const response = await sendToBackground(MessageTypes.GET_STATE);
  const fullData = { ...data, today: response?.today, settings: response?.settings };
  console.log('95459: Calling overlayManager.show with data:', { overlayType, settings: fullData.settings });
  await overlayManager.show(overlayType, fullData);
}

// Message listener
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('95459 content: received message', message.type, message.overlayType || message.newState || '');

  // Skip if context is invalid
  if (!extensionContextValid) {
    console.log('95459 content: context invalid, skipping');
    return false;
  }

  if (message.type === MessageTypes.STATE_CHANGED) {
    console.log('95459 content: handling state change to', message.newState);
    handleStateChange(message.newState, message);
    sendResponse({ received: true });
  } else if (message.type === MessageTypes.SHOW_OVERLAY) {
    console.log('95459 content: showing overlay', message.overlayType);
    showOverlay(message.overlayType, message);
    sendResponse({ shown: true });
  } else if (message.type === MessageTypes.HIDE_OVERLAY) {
    overlayManager.hide();
    sendResponse({ hidden: true });
  }
  return false;
});

// Initialize
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialize);
} else {
  initialize();
}

// Handle visibility change
document.addEventListener('visibilitychange', async () => {
  // Skip if context is invalid
  if (!extensionContextValid) {
    return;
  }

  if (document.visibilityState === 'visible' && currentState) {
    const response = await sendToBackground(MessageTypes.GET_STATE);
    if (response && response.state !== currentState) {
      await handleStateChange(response.state, response);
    }
    if (currentState === States.EVENING_ACTIVE || currentState === States.REST_ACTIVE) {
      floatingBubble.update(response?.today);
    }
  }
});

} // End of double-injection guard
