/**
 * Picture-in-Picture controller for bedtime reminder
 */
class PiPController {
  constructor() {
    this.pipWindow = null;
  }

  /**
   * Check if Document PiP is supported
   */
  isSupported() {
    return 'documentPictureInPicture' in window;
  }

  /**
   * Open bedtime PiP window
   */
  async open() {
    if (!this.isSupported()) {
      console.log('Document PiP not supported, using fallback');
      return this.fallbackNotification();
    }

    try {
      // Request PiP window
      this.pipWindow = await window.documentPictureInPicture.requestWindow({
        width: 320,
        height: 180
      });

      // Load styles
      const style = document.createElement('style');
      style.textContent = this.getStyles();
      this.pipWindow.document.head.appendChild(style);

      // Create content
      const content = this.createContent();
      this.pipWindow.document.body.appendChild(content);

      // Start time update
      this.startTimeUpdate();

      // Handle close
      this.pipWindow.addEventListener('pagehide', () => {
        this.pipWindow = null;
      });

      return true;
    } catch (error) {
      console.error('Failed to open PiP:', error);
      return this.fallbackNotification();
    }
  }

  /**
   * Get PiP styles
   */
  getStyles() {
    return `
      * {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }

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

      .time {
        font-size: 48px;
        font-weight: 300;
        color: #c9a87c;
        letter-spacing: 2px;
      }

      .message {
        font-size: 14px;
        color: rgba(255, 255, 255, 0.7);
        margin-top: 8px;
        line-height: 1.4;
      }

      .whisper {
        font-size: 12px;
        color: rgba(255, 255, 255, 0.5);
        font-style: italic;
        margin-top: 12px;
      }

      .button {
        margin-top: 16px;
        background: #c9a87c;
        color: rgb(26, 26, 46);
        border: none;
        border-radius: 6px;
        padding: 8px 16px;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        transition: background 0.2s;
      }

      .button:hover {
        background: #d4b78a;
      }
    `;
  }

  /**
   * Create PiP content
   */
  createContent() {
    const container = document.createElement('div');

    const now = new Date();
    const isAfterMidnight = now.getHours() < 5;

    container.innerHTML = `
      <div class="time" id="pip-time">${this.formatTime(now)}</div>
      <div class="message">
        ${isAfterMidnight
          ? "It's past midnight.<br>Tomorrow's waiting for a rested you."
          : "Bedtime.<br>The screen will be here tomorrow."}
      </div>
      ${isAfterMidnight ? '<div class="whisper">The night is for rest.</div>' : ''}
      <button class="button" id="pip-close">I'm heading to bed</button>
    `;

    // Handle close button
    const closeBtn = container.querySelector('#pip-close');
    closeBtn.addEventListener('click', () => {
      this.close();
      // Send acknowledgment to background
      chrome.runtime.sendMessage({ type: 'ACKNOWLEDGE_BEDTIME' });
    });

    return container;
  }

  /**
   * Format time for display
   */
  formatTime(date) {
    let hours = date.getHours();
    const minutes = date.getMinutes().toString().padStart(2, '0');
    const period = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${hours}:${minutes} ${period}`;
  }

  /**
   * Start updating time display
   */
  startTimeUpdate() {
    if (!this.pipWindow) return;

    const updateTime = () => {
      if (!this.pipWindow) return;

      const timeEl = this.pipWindow.document.getElementById('pip-time');
      if (timeEl) {
        timeEl.textContent = this.formatTime(new Date());
      }
    };

    // Update every minute
    setInterval(updateTime, 60000);
  }

  /**
   * Close PiP window
   */
  close() {
    if (this.pipWindow) {
      this.pipWindow.close();
      this.pipWindow = null;
    }
  }

  /**
   * Fallback notification for browsers without Document PiP
   */
  fallbackNotification() {
    // Use a simple notification or overlay instead
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('95459 - Bedtime', {
        body: 'The screen will be here tomorrow. Time for rest.',
        icon: chrome.runtime.getURL('assets/icons/icon128.png'),
        silent: true
      });
      return true;
    }

    // Request notification permission
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().then(permission => {
        if (permission === 'granted') {
          this.fallbackNotification();
        }
      });
    }

    return false;
  }
}

export const pipController = new PiPController();
