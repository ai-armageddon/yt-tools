const DEFAULTS = { maxSpeed: 4, step: 0.5 };
const PRESETS = [1, 1.5, 2, 2.5, 3, 4, 5, 8, 10, 16];

const $ = (id) => document.getElementById(id);
let settings = DEFAULTS;
let rate = null;

// Resolves to null when the active tab isn't a YouTube page with a player.
async function askTab(message) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    return (await chrome.tabs.sendMessage(tab.id, message)).rate;
  } catch {
    return null;
  }
}

function render() {
  $('rate').textContent = rate === null ? '–' : `${Number(rate.toFixed(2))}x`;
  $('maxSpeed').value = settings.maxSpeed;
  $('step').value = settings.step;
  $('presets').replaceChildren(
    ...PRESETS.filter((p) => p <= settings.maxSpeed).map((p) => {
      const button = document.createElement('button');
      button.textContent = `${p}x`;
      button.disabled = rate === null;
      button.setAttribute('aria-pressed', String(p === rate));
      button.onclick = async () => {
        rate = await askTab({ type: 'set-rate', rate: p });
        render();
      };
      return button;
    })
  );
}

for (const key of ['maxSpeed', 'step']) {
  $(key).onchange = async (e) => {
    settings = { ...settings, [key]: Number(e.target.value) };
    await chrome.storage.sync.set(settings);
    rate = await askTab({ type: 'get-rate' });
    render();
  };
}

(async () => {
  settings = await chrome.storage.sync.get(DEFAULTS);
  rate = await askTab({ type: 'get-rate' });
  render();
})();
