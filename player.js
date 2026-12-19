// YT Tools: extends YouTube's speed shortcuts past 2x.
//   Shift + >   faster
//   Shift + <   slower
//
// Runs in the page's own world so it can talk to YouTube's player API. YouTube
// handles every speed it supports natively; this script only takes over above
// that, by setting playbackRate on the <video> element directly.
(() => {
  const EPS = 1e-6;
  const CHROME_MAX = 16; // Chrome throws if playbackRate goes higher
  const STORE_KEY = 'yt-tools-rate';

  const settings = { maxSpeed: 4, step: 0.5 };

  // Speed above YouTube's limit that we're holding, or null when YouTube is in
  // charge. Kept per tab, the same way YouTube remembers its own speed.
  let boost = null;
  let lastMenuClick = -Infinity;

  try {
    const saved = Number(sessionStorage.getItem(STORE_KEY));
    if (saved > 0 && saved <= CHROME_MAX) boost = saved;
  } catch {}

  function setBoost(rate) {
    boost = rate;
    try {
      if (rate === null) sessionStorage.removeItem(STORE_KEY);
      else sessionStorage.setItem(STORE_KEY, String(rate));
    } catch {}
  }

  // --- Player ----------------------------------------------------------------

  function getPlayer() {
    const id = location.pathname.startsWith('/shorts/') ? 'shorts-player' : 'movie_player';
    const player = document.getElementById(id);
    return player && typeof player.setPlaybackRate === 'function' ? player : null;
  }

  const getVideo = (player) => player?.querySelector('video') ?? null;
  const isAd = (player) => player.classList.contains('ad-showing');

  // At least 2, because YouTube reports only [1] while an ad is playing.
  function nativeMax(player) {
    return Math.max(2, ...(player.getAvailablePlaybackRates?.() ?? []));
  }

  // There is nothing to fast-forward into at the live edge; it would only stall.
  function atLiveEdge(player) {
    return Boolean(player.getVideoData?.()?.isLive && player.isAtLiveHead?.());
  }

  function currentRate(player) {
    return boost ?? player.getPlaybackRate();
  }

  // YouTube resets the element between videos and after ads. Put our speed back.
  function enforce() {
    if (boost === null) return;
    const player = getPlayer();
    const video = getVideo(player);
    if (!video || isAd(player) || atLiveEdge(player)) return;
    if (Math.abs(video.playbackRate - boost) > EPS) video.playbackRate = boost;
  }

  function setRate(player, rate) {
    const limit = nativeMax(player);
    const target = Math.min(Math.max(rate, 0.25), settings.maxSpeed, CHROME_MAX);
    if (target > limit + EPS) {
      // Park YouTube at its own maximum so its menu is as close as it can be.
      setBoost(target);
      player.setPlaybackRate(limit);
      enforce();
    } else {
      setBoost(null);
      player.setPlaybackRate(target);
      const video = getVideo(player);
      if (video && !isAd(player)) video.playbackRate = target;
    }
    showToast(player, target);
  }

  // Next stop above YouTube's limit. Returns the limit itself when stepping
  // back down out of our range.
  function nextRate(current, limit, direction) {
    const steps = (current - limit) / settings.step;
    const k = direction > 0 ? Math.floor(steps + EPS) + 1 : Math.ceil(steps - EPS) - 1;
    return Math.min(limit + Math.max(k, 0) * settings.step, Math.max(settings.maxSpeed, limit));
  }

  // --- On-screen readout -----------------------------------------------------

  let toast = null;
  let hideTimer = 0;

  const format = (rate) => `${Number(rate.toFixed(2))}x`;

  function showToast(player, rate) {
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'yt-tools-toast';
      Object.assign(toast.style, {
        position: 'absolute',
        top: '10%',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: '2000',
        padding: '10px 20px',
        borderRadius: '4px',
        background: 'rgba(0, 0, 0, 0.6)',
        color: '#fff',
        font: '500 20px/1.2 "YouTube Noto", Roboto, Arial, sans-serif',
        pointerEvents: 'none',
        transition: 'opacity 140ms ease',
      });
    }
    // Inside the player, so it still shows in fullscreen.
    if (toast.parentNode !== player) player.appendChild(toast);
    toast.textContent = format(rate);
    toast.style.opacity = '1';
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => (toast.style.opacity = '0'), 800);
  }

  // --- Keyboard --------------------------------------------------------------

  function isTyping(e) {
    const el = e.composedPath()[0];
    return (
      el instanceof Element &&
      Boolean(el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'))
    );
  }

  function directionFor(e) {
    if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return 0;
    if (e.key === '>') return 1;
    if (e.key === '<') return -1;
    return 0;
  }

  addEventListener(
    'keydown',
    (e) => {
      const direction = directionFor(e);
      if (!direction || e.isComposing || isTyping(e)) return;

      const player = getPlayer();
      if (!player || isAd(player)) return;

      const limit = nativeMax(player);
      const current = currentRate(player);
      const ours = boost !== null || (direction > 0 && current >= limit - EPS);
      if (!ours) return; // within YouTube's range: let YouTube handle it

      e.preventDefault();
      e.stopImmediatePropagation();
      setRate(player, nextRate(current, limit, direction));
    },
    true
  );

  // --- Staying in sync with YouTube ------------------------------------------

  // Picking a speed in YouTube's own menu should win over ours.
  addEventListener(
    'click',
    (e) => {
      if (!(e.target instanceof Element) || !e.target.closest('.ytp-settings-menu')) return;
      lastMenuClick = performance.now();

      // YouTube ignores a click on the speed it thinks it's already at (2x while
      // we're boosting), so no ratechange follows. Handle that one here.
      if (boost === null) return;
      const option = e.target.closest('.ytp-variable-speed-panel-preset-button, [role="menuitemradio"]');
      const player = getPlayer();
      if (!option || !player || isAd(player)) return;
      const picked = Number(option.textContent.trim().replace(',', '.'));
      if (picked !== player.getPlaybackRate()) return;
      setBoost(null);
      getVideo(player).playbackRate = picked;
    },
    true
  );

  // Media events don't bubble, but they do pass through the capture phase.
  document.addEventListener(
    'ratechange',
    (e) => {
      if (boost === null) return;
      const player = getPlayer();
      if (!player || e.target !== getVideo(player) || isAd(player)) return;
      if (Math.abs(e.target.playbackRate - boost) <= EPS) return;
      if (performance.now() - lastMenuClick < 1000) setBoost(null);
      else enforce();
    },
    true
  );
  for (const type of ['loadedmetadata', 'playing', 'timeupdate']) {
    document.addEventListener(type, enforce, true);
  }

  // --- Messages from bridge.js (settings and the popup) ----------------------

  addEventListener('yt-tools:settings', (e) => {
    const next = JSON.parse(e.detail);
    if (next.maxSpeed >= 2 && next.maxSpeed <= CHROME_MAX) settings.maxSpeed = next.maxSpeed;
    if (next.step > 0) settings.step = next.step;
    if (boost !== null && boost > settings.maxSpeed) {
      const player = getPlayer();
      if (player) setRate(player, settings.maxSpeed);
      else setBoost(settings.maxSpeed);
    }
  });

  addEventListener('yt-tools:set-rate', (e) => {
    const player = getPlayer();
    const rate = Number(e.detail);
    if (player && rate > 0) setRate(player, rate);
  });

  addEventListener('yt-tools:get-rate', () => {
    const player = getPlayer();
    const detail = player ? String(currentRate(player)) : '';
    dispatchEvent(new CustomEvent('yt-tools:rate', { detail }));
  });
})();
