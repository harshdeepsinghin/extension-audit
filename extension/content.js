// Listen for window message events from the webpage
window.addEventListener("message", (event) => {
  // Only accept messages from same window context
  if (event.source !== window) return;
  
  if (event.data && event.data.source === "page" && event.data.action === "get_extensions") {
    chrome.runtime.sendMessage({ action: "get_extensions" }, (response) => {
      if (chrome.runtime.lastError) {
        console.warn("[ExtensionAudit] Failed to connect to background:", chrome.runtime.lastError.message);
        return;
      }
      
      // Send response data back to the page
      window.postMessage({
        source: "extension",
        action: "get_extensions_response",
        extensions: response || []
      }, "*");
    });
  }
});

// Inject helper attribute to let page know the extension is active
document.documentElement.setAttribute("data-extensionaudit-installed", "true");
