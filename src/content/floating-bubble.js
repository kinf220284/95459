import { MessageTypes } from '../shared/constants.js';
import { sendToBackground } from '../shared/messaging.js';

/**
 * Floating bubble component for evening mode
 */
class FloatingBubble {
  constructor() {
    this.container = null;
    this.shadow = null;
    this.bubble = null;
    this.isDragging = false;
    this.dragOffset = { x: 0, y: 0 };
    this.position = { x: 20, y: 20 }; // Default bottom-right offset
    this.today = null;
  }

  /**
   * Initialize the floating bubble
   */
  async initialize(today) {
    if (this.container) return;

    this.today = today;

    // Load saved position and lock status
    const state = await sendToBackground(MessageTypes.GET_STATE);
    if (state?.bubblePosition) {
      this.position = state.bubblePosition;
    }
    this.isGoalLocked = state?.isGoalLocked || false;

    // Create container with shadow DOM
    this.container = document.createElement('div');
    this.container.id = '95459-bubble-container';
    this.container.style.cssText = `
      position: fixed !important;
      z-index: 2147483646 !important;
      pointer-events: none !important;
    `;

    this.shadow = this.container.attachShadow({ mode: 'closed' });

    // Add styles
    await this.loadStyles();

    // Create bubble element
    this.createBubble();

    // Add to document
    document.body.appendChild(this.container);

    // Set initial position
    this.updatePosition();
  }

  /**
   * Load styles into shadow DOM
   */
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

  /**
   * Create the bubble element
   */
  createBubble() {
    this.bubble = document.createElement('div');
    this.bubble.className = 'floating-bubble';
    this.bubble.style.pointerEvents = 'auto';

    const completedCount = this.today?.microActions?.filter(a => a.done).length || 0;
    const totalCount = this.today?.microActions?.length || 0;
    const isLocked = this.isGoalLocked || false;

    this.bubble.innerHTML = `
      <span class="floating-bubble-icon">🌙</span>
      <div class="floating-bubble-tooltip">
        ${isLocked ? '🔒 ' : ''}${this.today?.eveningTask || 'Evening mode active'}
        ${totalCount > 0 ? `<br>${completedCount}/${totalCount} steps done` : ''}
      </div>
    `;

    // Drag handlers
    this.bubble.addEventListener('mousedown', this.handleDragStart.bind(this));
    document.addEventListener('mousemove', this.handleDragMove.bind(this));
    document.addEventListener('mouseup', this.handleDragEnd.bind(this));

    // Touch handlers for mobile
    this.bubble.addEventListener('touchstart', this.handleTouchStart.bind(this));
    document.addEventListener('touchmove', this.handleTouchMove.bind(this));
    document.addEventListener('touchend', this.handleDragEnd.bind(this));

    // Click handler (only fires if not dragged)
    this.bubble.addEventListener('click', this.handleClick.bind(this));

    this.shadow.appendChild(this.bubble);
  }

  /**
   * Update bubble position
   */
  updatePosition() {
    if (!this.bubble) return;

    // Position from bottom-right
    this.bubble.style.position = 'fixed';
    this.bubble.style.right = `${this.position.x}px`;
    this.bubble.style.bottom = `${this.position.y}px`;
    this.bubble.style.left = 'auto';
    this.bubble.style.top = 'auto';
  }

  /**
   * Handle drag start
   */
  handleDragStart(e) {
    if (e.button !== 0) return; // Only left click

    this.isDragging = true;
    this.hasMoved = false;

    const rect = this.bubble.getBoundingClientRect();
    this.dragOffset = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };

    this.bubble.style.cursor = 'grabbing';
    e.preventDefault();
  }

  /**
   * Handle touch start
   */
  handleTouchStart(e) {
    this.isDragging = true;
    this.hasMoved = false;

    const touch = e.touches[0];
    const rect = this.bubble.getBoundingClientRect();
    this.dragOffset = {
      x: touch.clientX - rect.left,
      y: touch.clientY - rect.top
    };

    e.preventDefault();
  }

  /**
   * Handle drag move
   */
  handleDragMove(e) {
    if (!this.isDragging) return;

    this.hasMoved = true;

    const newRight = window.innerWidth - e.clientX - (56 - this.dragOffset.x);
    const newBottom = window.innerHeight - e.clientY - (56 - this.dragOffset.y);

    // Constrain to viewport
    this.position.x = Math.max(10, Math.min(window.innerWidth - 66, newRight));
    this.position.y = Math.max(10, Math.min(window.innerHeight - 66, newBottom));

    this.updatePosition();
  }

  /**
   * Handle touch move
   */
  handleTouchMove(e) {
    if (!this.isDragging) return;

    this.hasMoved = true;

    const touch = e.touches[0];
    const newRight = window.innerWidth - touch.clientX - (56 - this.dragOffset.x);
    const newBottom = window.innerHeight - touch.clientY - (56 - this.dragOffset.y);

    this.position.x = Math.max(10, Math.min(window.innerWidth - 66, newRight));
    this.position.y = Math.max(10, Math.min(window.innerHeight - 66, newBottom));

    this.updatePosition();
    e.preventDefault();
  }

  /**
   * Handle drag end
   */
  handleDragEnd() {
    if (!this.isDragging) return;

    this.isDragging = false;
    this.bubble.style.cursor = 'grab';

    // Save position if moved
    if (this.hasMoved) {
      sendToBackground(MessageTypes.UPDATE_BUBBLE_POSITION, {
        position: this.position
      });
    }
  }

  /**
   * Handle click (show details)
   */
  handleClick(e) {
    if (this.hasMoved) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // Could open a mini panel or trigger prompt
    // For now, just a visual feedback
    this.bubble.style.transform = 'scale(1.2)';
    setTimeout(() => {
      this.bubble.style.transform = 'scale(1)';
    }, 150);
  }

  /**
   * Update bubble data
   */
  update(today, isGoalLocked = false) {
    this.today = today;
    this.isGoalLocked = isGoalLocked;

    if (this.bubble) {
      const completedCount = today?.microActions?.filter(a => a.done).length || 0;
      const totalCount = today?.microActions?.length || 0;

      const tooltip = this.bubble.querySelector('.floating-bubble-tooltip');
      if (tooltip) {
        tooltip.innerHTML = `
          ${isGoalLocked ? '🔒 ' : ''}${today?.eveningTask || 'Evening mode active'}
          ${totalCount > 0 ? `<br>${completedCount}/${totalCount} steps done` : ''}
        `;
      }
    }
  }

  /**
   * Show the bubble
   */
  show() {
    if (this.container) {
      this.container.style.display = 'block';
    }
  }

  /**
   * Hide the bubble
   */
  hide() {
    if (this.container) {
      this.container.style.display = 'none';
    }
  }

  /**
   * Destroy the bubble
   */
  destroy() {
    if (this.container) {
      this.container.remove();
      this.container = null;
      this.shadow = null;
      this.bubble = null;
    }
  }
}

export const floatingBubble = new FloatingBubble();
