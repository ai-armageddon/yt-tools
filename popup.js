const DEFAULTS = { maxSpeed: 4, step: 0.5, defaultSpeed: 0 };
const PRESETS = [1, 1.5, 2, 2.5, 3, 4, 5, 8, 10, 16];
const DEFAULT_SPEEDS = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.5, 4, 5, 6, 8, 10, 16];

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
  $('defaultSpeed').replaceChildren(
    new Option('Off', 0),
    ...DEFAULT_SPEEDS.filter((s) => s <= settings.maxSpeed).map((s) => new Option(`${s}x`, s))
  );
  $('defaultSpeed').value = settings.defaultSpeed;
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

for (const key of ['maxSpeed', 'step', 'defaultSpeed']) {
  $(key).onchange = async (e) => {
    settings = { ...settings, [key]: Number(e.target.value) };
    settings.defaultSpeed = Math.min(settings.defaultSpeed, settings.maxSpeed);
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
