chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "get_extensions") {
    chrome.management.getAll((extensions) => {
      // Filter out our own extension and return other installed browser extensions
      const selfId = chrome.runtime.id;
      const list = extensions.filter(ext => ext.id !== selfId && ext.type === 'extension');
      sendResponse(list);
    });
    return true; // Keep response channel open for asynchronous reply
  }
});
