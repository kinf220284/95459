/**
 * Send a message to the background script
 */
export async function sendToBackground(type, data = {}) {
  try {
    const response = await chrome.runtime.sendMessage({ type, ...data });
    return response;
  } catch (error) {
    // Silently handle - background might not be ready
    return null;
  }
}

/**
 * Send a message to a specific tab's content script
 */
export async function sendToTab(tabId, type, data = {}) {
  try {
    const response = await chrome.tabs.sendMessage(tabId, { type, ...data });
    return response;
  } catch (error) {
    // Expected when content script isn't loaded yet - silently handle
    return null;
  }
}

/**
 * Send a message to all tabs
 */
export async function broadcastToTabs(type, data = {}) {
  try {
    const tabs = await chrome.tabs.query({});
    const promises = tabs.map(tab => {
      // Only send to http/https tabs
      if (tab.url?.startsWith('http')) {
        return sendToTab(tab.id, type, data).catch(() => null);
      }
      return Promise.resolve(null);
    });
    return Promise.all(promises);
  } catch (error) {
    // Silently handle
    return [];
  }
}

/**
 * Send a message to the currently active tab (fix for overlay not showing)
 * Note: Service workers don't have "currentWindow", so we query all active tabs
 */
export async function sendToActiveTab(type, data = {}) {
  try {
    // Query active tabs in all windows (service workers don't have currentWindow)
    const tabs = await chrome.tabs.query({ active: true });
    console.log('sendToActiveTab: found', tabs.length, 'active tabs');

    // Try to send to all active tabs (one per window)
    const results = await Promise.all(
      tabs
        .filter(tab => tab.url?.startsWith('http'))
        .map(tab => {
          console.log('sendToActiveTab: sending to tab', tab.id, tab.url);
          return sendToTab(tab.id, type, data).catch(() => null);
        })
    );
    return results.find(r => r !== null) || null;
  } catch (error) {
    console.error('sendToActiveTab error:', error);
    return null;
  }
}

/**
 * Create a message listener with type-based handlers
 */
export function createMessageListener(handlers) {
  return (message, sender, sendResponse) => {
    const handler = handlers[message.type];
    if (handler) {
      const result = handler(message, sender);
      if (result instanceof Promise) {
        result.then(sendResponse).catch(error => {
          console.error('Handler error:', error);
          sendResponse({ error: error.message });
        });
        return true; // Keep channel open for async response
      }
      sendResponse(result);
    }
    return false;
  };
}
