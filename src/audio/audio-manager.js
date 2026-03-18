import { StorageKeys } from '../shared/constants.js';

/**
 * Audio manager for voiceovers
 */
class AudioManager {
  constructor() {
    this.audioContext = null;
    this.isUnlocked = false;
    this.pendingAudio = null;
    this.settings = null;
  }

  /**
   * Initialize audio manager
   */
  async initialize() {
    // Load settings
    const data = await chrome.storage.local.get(StorageKeys.SETTINGS);
    this.settings = data[StorageKeys.SETTINGS] || { audioEnabled: true, volume: 0.7 };

    // Create audio context (will be suspended until user gesture)
    try {
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
    } catch (error) {
      console.warn('AudioContext not available:', error);
    }

    // Set up unlock listener
    this.setupUnlockListener();
  }

  /**
   * Set up listener to unlock audio on first user gesture
   */
  setupUnlockListener() {
    const unlock = async () => {
      if (this.isUnlocked) return;

      if (this.audioContext && this.audioContext.state === 'suspended') {
        try {
          await this.audioContext.resume();
          this.isUnlocked = true;
          console.log('Audio unlocked');

          // Play pending audio if any
          if (this.pendingAudio) {
            this.playFile(this.pendingAudio);
            this.pendingAudio = null;
          }
        } catch (error) {
          console.warn('Failed to unlock audio:', error);
        }
      }

      // Remove listeners after unlock
      document.removeEventListener('click', unlock);
      document.removeEventListener('touchstart', unlock);
      document.removeEventListener('keydown', unlock);
    };

    document.addEventListener('click', unlock, { once: true });
    document.addEventListener('touchstart', unlock, { once: true });
    document.addEventListener('keydown', unlock, { once: true });
  }

  /**
   * Play an audio file
   */
  async playFile(filename) {
    if (!this.settings?.audioEnabled) {
      return false;
    }

    if (!this.isUnlocked) {
      // Queue audio for when it's unlocked
      this.pendingAudio = filename;
      return false;
    }

    try {
      const audioUrl = chrome.runtime.getURL(`src/audio/voiceovers/${filename}`);
      const audio = new Audio(audioUrl);
      audio.volume = this.settings.volume || 0.7;

      await audio.play();
      return true;
    } catch (error) {
      console.warn('Failed to play audio:', error);
      return false;
    }
  }

  /**
   * Play a specific voiceover
   */
  async playVoiceover(type) {
    const files = {
      morning: 'morning.mp3',
      logoff: 'logoff.mp3',
      reminder: 'reminder.mp3',
      bedtime: 'bedtime.mp3',
      tiredBrain: 'tired-brain.mp3'
    };

    const file = files[type];
    if (file) {
      return this.playFile(file);
    }
    return false;
  }

  /**
   * Update settings
   */
  updateSettings(settings) {
    this.settings = settings;
  }

  /**
   * Set volume
   */
  setVolume(volume) {
    if (this.settings) {
      this.settings.volume = volume;
    }
  }

  /**
   * Toggle mute
   */
  toggleMute() {
    if (this.settings) {
      this.settings.audioEnabled = !this.settings.audioEnabled;
      return this.settings.audioEnabled;
    }
    return false;
  }
}

export const audioManager = new AudioManager();
