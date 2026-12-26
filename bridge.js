// Connects extension storage and the popup to player.js, which runs in the
// page's world and has no access to chrome.* APIs.
const DEFAULTS = { maxSpeed: 4, step: 0.5, defaultSpeed: 0 };

const send = (name, detail) => dispatchEvent(new CustomEvent(`yt-tools:${name}`, { detail }));

async function pushSettings() {
  send('settings', JSON.stringify(await chrome.storage.sync.get(DEFAULTS)));
}

// Events are synchronous, so the reply has arrived by the time send() returns.
function readRate() {
  let rate = null;
  const onRate = (e) => (rate = e.detail ? Number(e.detail) : null);
  addEventListener('yt-tools:rate', onRate);
  send('get-rate');
  removeEventListener('yt-tools:rate', onRate);
  return rate;
}

chrome.storage.onChanged.addListener(pushSettings);
pushSettings();

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'set-rate') send('set-rate', String(message.rate));
  sendResponse({ rate: readRate() });
});
