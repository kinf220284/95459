/**
 * Onboarding script
 * Note: Using inline constants since onboarding page loads via HTML
 */

// Storage keys
const StorageKeys = {
  SETTINGS: 'settings',
  FIRST_RUN: 'firstRun'
};

// Default settings
const DefaultSettings = {
  logoffTime: '18:30',
  bedtime: '22:30',
  audioEnabled: true,
  volume: 0.7
};

let currentStep = 1;

// Go to next step
function nextStep() {
  const current = document.querySelector(`.step[data-step="${currentStep}"]`);
  const next = document.querySelector(`.step[data-step="${currentStep + 1}"]`);

  if (current && next) {
    current.classList.remove('active');
    next.classList.add('active');

    // Update dots
    const currentDot = document.querySelector(`.dot[data-dot="${currentStep}"]`);
    const nextDot = document.querySelector(`.dot[data-dot="${currentStep + 1}"]`);
    if (currentDot) currentDot.classList.remove('active');
    if (nextDot) nextDot.classList.add('active');

    currentStep++;
  }
}

// Save settings and go to final step
async function saveAndFinish() {
  const logoffTime = document.getElementById('logoff-time').value;
  const bedtime = document.getElementById('bedtime').value;

  try {
    // Save settings
    const settings = {
      ...DefaultSettings,
      logoffTime,
      bedtime
    };

    await chrome.storage.local.set({
      [StorageKeys.SETTINGS]: settings,
      [StorageKeys.FIRST_RUN]: false
    });

    // Go to final step
    nextStep();

  } catch (error) {
    console.error('Failed to save settings:', error);
  }
}

// Close onboarding
function closeOnboarding() {
  // Close this tab
  window.close();
}

// Make functions available globally
window.nextStep = nextStep;
window.saveAndFinish = saveAndFinish;
window.closeOnboarding = closeOnboarding;

// Initialize dots click behavior
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.dot').forEach((dot, index) => {
    dot.addEventListener('click', () => {
      const targetStep = index + 1;
      if (targetStep <= currentStep) {
        // Can go back
        const activeStep = document.querySelector('.step.active');
        const targetStepEl = document.querySelector(`.step[data-step="${targetStep}"]`);

        if (activeStep) activeStep.classList.remove('active');
        if (targetStepEl) targetStepEl.classList.add('active');

        document.querySelectorAll('.dot').forEach(d => d.classList.remove('active'));
        const targetDot = document.querySelector(`.dot[data-dot="${targetStep}"]`);
        if (targetDot) targetDot.classList.add('active');

        currentStep = targetStep;
      }
    });
  });
});
