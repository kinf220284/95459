import { OverlayTypes } from '../shared/constants.js';
import { createMorningCheckinOverlay } from './overlays/morning-checkin.js';
import { createLogoffRitualOverlay } from './overlays/logoff-ritual.js';
import { createEveningPromptOverlay } from './overlays/evening-prompt.js';
import { createTiredBrainOverlay } from './overlays/tired-brain.js';

/**
 * Overlay Manager - handles Shadow DOM overlay injection
 */
class OverlayManager {
  constructor() {
    this.container = null;
    this.shadow = null;
    this.currentOverlay = null;
    this.styles = null;
  }

  /**
   * Initialize the overlay container with Shadow DOM
   */
  async initialize() {
    if (this.container) return;

    // Create container
    this.container = document.createElement('div');
    this.container.id = '95459-overlay-container';
    this.container.style.cssText = `
      position: fixed !important;
      inset: 0 !important;
      z-index: 2147483647 !important;
      pointer-events: none !important;
    `;

    // Attach closed shadow DOM for style isolation
    this.shadow = this.container.attachShadow({ mode: 'closed' });

    // Load styles
    await this.loadStyles();

    // Append to document
    document.body.appendChild(this.container);
  }

  /**
   * Load CSS styles into shadow DOM
   */
  async loadStyles() {
    try {
      const cssUrl = chrome.runtime.getURL('src/content/styles/overlay.css');
      const response = await fetch(cssUrl);
      const cssText = await response.text();

      const style = document.createElement('style');
      style.textContent = cssText;
      this.shadow.appendChild(style);
      this.styles = style;
    } catch (error) {
      console.error('Failed to load overlay styles:', error);
    }
  }

  /**
   * Show an overlay by type
   */
  async show(overlayType, data = {}) {
    await this.initialize();

    // Remove existing overlay
    this.hide();

    // Create overlay based on type
    let overlayElement;

    switch (overlayType) {
      case OverlayTypes.MORNING_CHECKIN:
        overlayElement = createMorningCheckinOverlay(data, () => this.hide());
        break;

      case OverlayTypes.LOGOFF_RITUAL:
        overlayElement = createLogoffRitualOverlay(data, () => this.hide());
        break;

      case OverlayTypes.EVENING_PROMPT:
        overlayElement = createEveningPromptOverlay(data, () => this.hide());
        break;

      case OverlayTypes.TIRED_BRAIN:
        overlayElement = createTiredBrainOverlay(data, () => this.hide());
        break;

      default:
        console.warn('Unknown overlay type:', overlayType);
        return;
    }

    if (overlayElement) {
      // Enable pointer events on overlay
      overlayElement.style.pointerEvents = 'auto';
      this.shadow.appendChild(overlayElement);
      this.currentOverlay = overlayElement;
      this.container.style.pointerEvents = 'auto';
    }
  }

  /**
   * Hide current overlay
   */
  hide() {
    if (this.currentOverlay) {
      this.currentOverlay.remove();
      this.currentOverlay = null;
      this.container.style.pointerEvents = 'none';
    }
  }

  /**
   * Check if an overlay is currently showing
   */
  isShowing() {
    return this.currentOverlay !== null;
  }

  /**
   * Destroy the overlay manager
   */
  destroy() {
    if (this.container) {
      this.container.remove();
      this.container = null;
      this.shadow = null;
      this.currentOverlay = null;
    }
  }
}

export const overlayManager = new OverlayManager();
