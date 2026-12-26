// YT Tools: extends YouTube's speed shortcuts past 2x.
//   Shift + >   faster
//   Shift + <   slower
// If a default speed is set, it also asks which speed to use before a video plays.
//
// Runs in the page's own world so it can talk to YouTube's player API. YouTube
// handles every speed it supports natively; this script only takes over above
// that, by setting playbackRate on the <video> element directly.
(() => {
  const EPS = 1e-6;
  const CHROME_MAX = 16; // Chrome throws if playbackRate goes higher
  const STORE_KEY = 'yt-tools-rate';

  const settings = { maxSpeed: 4, step: 0.5, defaultSpeed: 0 }; // defaultSpeed 0 is off
  let settingsLoaded = false;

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

  // --- Speed prompt before a video plays -------------------------------------

  const PROMPT_SECONDS = 5;
  const PROMPT_CSS = `
    :host { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 2001; }
    .card { box-sizing: border-box; width: 260px; padding: 16px; border-radius: 12px; overflow: hidden; position: relative;
      background: #0f0f0f; color: #fff; text-align: center; cursor: default; user-select: none;
      font: 14px/1.4 "YouTube Noto", Roboto, Arial, sans-serif; }
    .row { display: flex; justify-content: space-between; align-items: center; margin: 8px 0 12px; }
    output { font-size: 28px; font-weight: 500; font-variant-numeric: tabular-nums; }
    button { border: 0; border-radius: 18px; height: 36px; font: inherit; font-weight: 500; cursor: pointer; }
    button:focus-visible { outline: 2px solid #3ea6ff; outline-offset: 2px; }
    .step { width: 36px; font-size: 20px; background: rgba(255, 255, 255, 0.15); color: #fff; }
    .step:hover { background: rgba(255, 255, 255, 0.25); }
    .play { width: 100%; background: #f1f1f1; color: #0f0f0f; }
    .play:hover { background: #d9d9d9; }
    .hint { margin-top: 10px; font-size: 12px; color: #aaa; }
  `;

  // The open prompt, or null: { player, videoId, rate, deadline, timer, host, ... }
  let prompt = null;
  let askedId = null; // last video we asked about, so replays and seeks don't ask again
  const swallowedKeys = new Set();

  const getVideoId = (player) => player.getVideoData?.()?.video_id || null;
  const isWatchPage = () => /^\/(watch$|live\/)/.test(location.pathname);

  function hold(player) {
    player.pauseVideo?.();
    const video = getVideo(player);
    if (video && !video.paused) video.pause();
  }

  function resume(player) {
    if (player.playVideo) player.playVideo();
    else getVideo(player)?.play().catch(() => {});
  }

  // Runs whenever a video starts or progresses, and asks once per video.
  function maybePrompt(e) {
    const player = getPlayer();
    const video = getVideo(player);
    if (!video || e.target !== video) return;
    if (prompt) checkPrompt();
    if (prompt) return;
    if (!settingsLoaded || video.paused || !isWatchPage() || isAd(player)) return;

    const videoId = getVideoId(player);
    if (!videoId || videoId === askedId) return;
    askedId = videoId;
    if (!settings.defaultSpeed || player.getVideoData().isLive) return;
    openPrompt(player, videoId);
  }

  function openPrompt(player, videoId) {
    hold(player);

    const make = (tag, className, text) => {
      const el = document.createElement(tag);
      el.className = className;
      el.textContent = text;
      return el;
    };
    const button = (className, text, label, onclick) => {
      const el = make('button', className, text);
      el.type = 'button';
      if (label) el.setAttribute('aria-label', label);
      el.onclick = onclick;
      return el;
    };

    const host = document.createElement('div');
    host.id = 'yt-tools-prompt';
    const root = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(PROMPT_CSS);
    root.adoptedStyleSheets = [sheet];

    const card = make('div', 'card', '');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Playback speed');
    const row = make('div', 'row', '');
    const output = make('output', '', '');
    const play = button('play', '', '', () => finishPrompt());
    row.append(
      button('step', '−', 'Slower', () => stepPrompt(-1)),
      output,
      button('step', '+', 'Faster', () => stepPrompt(1))
    );
    card.append(make('div', '', 'Play at this speed?'), row, play, make('div', 'hint', '← → change · Enter play'));
    root.append(card);

    // Keep clicks on the card from reaching the player, which would toggle playback.
    for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend']) {
      host.addEventListener(type, (e) => e.stopPropagation());
    }

    prompt = { player, videoId, host, output, play, rate: Math.min(settings.defaultSpeed, settings.maxSpeed) };
    restartCountdown();
    prompt.timer = setInterval(checkPrompt, 200);
    player.appendChild(host); // inside the player, so it still shows in fullscreen
  }

  function renderPrompt() {
    prompt.output.textContent = format(prompt.rate);
    const seconds = Math.max(1, Math.ceil((prompt.deadline - performance.now()) / 1000));
    prompt.play.textContent = `Play (${seconds})`;
  }

  function restartCountdown() {
    prompt.deadline = performance.now() + PROMPT_SECONDS * 1000;
    renderPrompt();
  }

  function checkPrompt() {
    const { player, videoId, deadline } = prompt;
    if (getPlayer() !== player || !isWatchPage() || getVideoId(player) !== videoId) {
      closePrompt(); // moved on to something else
    } else if (isAd(player)) {
      // An ad slipped in first. Let it run and ask again when the video starts.
      closePrompt();
      askedId = null;
      resume(player);
    } else if (performance.now() >= deadline) {
      finishPrompt();
    } else {
      if (!getVideo(player)?.paused) hold(player); // YouTube tried to start it anyway
      renderPrompt();
    }
  }

  function stepPrompt(direction) {
    const limit = nativeMax(prompt.player);
    const { rate } = prompt;
    const next =
      rate > limit + EPS || (direction > 0 && rate >= limit - EPS)
        ? nextRate(rate, limit, direction)
        : Math.min(rate + direction * 0.25, limit);
    prompt.rate = Math.min(Math.max(next, 0.25), settings.maxSpeed);
    restartCountdown();
  }

  function closePrompt() {
    clearInterval(prompt.timer);
    prompt.host.remove();
    prompt = null;
  }

  function finishPrompt(rate = prompt.rate) {
    const { player } = prompt;
    closePrompt();
    setRate(player, rate);
    resume(player);
  }

  function swallow(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  // Registered before the shortcut handler below, so the prompt gets keys first.
  addEventListener(
    'keydown',
    (e) => {
      if (!prompt || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || isTyping(e)) return;
      const inPrompt = e.composedPath().includes(prompt.host);
      const direction =
        directionFor(e) || { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key] || 0;

      if (direction) {
        swallow(e);
        stepPrompt(direction);
      } else if (e.key === 'Tab') {
        if (inPrompt) return;
        swallow(e);
        prompt.play.focus();
      } else if (e.key === 'Enter' || e.key === ' ' || e.key === 'k') {
        // A focused button in the prompt handles its own Enter and Space.
        if (inPrompt && e.key !== 'k') e.stopImmediatePropagation();
        else {
          swallow(e);
          if (!e.repeat) finishPrompt();
        }
      } else {
        return;
      }
      swallowedKeys.add(e.code);
    },
    true
  );

  // YouTube also acts on keyup (Space toggles playback), so hide the other half too.
  addEventListener(
    'keyup',
    (e) => {
      if (swallowedKeys.delete(e.code)) e.stopImmediatePropagation();
    },
    true
  );

  // Clicking the video or its play button while we're holding it means "play".
  addEventListener(
    'click',
    (e) => {
      if (!prompt || !(e.target instanceof Element) || !prompt.player.contains(e.target)) return;
      if (!e.target.closest('.html5-video-container, .ytp-play-button, .ytp-large-play-button, .ytp-cued-thumbnail-overlay')) return;
      swallow(e);
      finishPrompt();
    },
    true
  );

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
      // Picking a speed in YouTube's menu answers the prompt.
      if (prompt && e.target === getVideo(prompt.player) && performance.now() - lastMenuClick < 1000) {
        finishPrompt(prompt.player.getPlaybackRate());
        return;
      }
      if (boost === null) return;
      const player = getPlayer();
      if (!player || e.target !== getVideo(player) || isAd(player)) return;
      if (Math.abs(e.target.playbackRate - boost) <= EPS) return;
      if (performance.now() - lastMenuClick < 1000) setBoost(null);
      else enforce();
    },
    true
  );
  for (const type of ['play', 'playing', 'timeupdate']) {
    document.addEventListener(type, maybePrompt, true);
  }
  for (const type of ['loadedmetadata', 'playing', 'timeupdate']) {
    document.addEventListener(type, enforce, true);
  }

  // --- Messages from bridge.js (settings and the popup) ----------------------

  addEventListener('yt-tools:settings', (e) => {
    const next = JSON.parse(e.detail);
    if (next.maxSpeed >= 2 && next.maxSpeed <= CHROME_MAX) settings.maxSpeed = next.maxSpeed;
    if (next.step > 0) settings.step = next.step;
    if (next.defaultSpeed >= 0 && next.defaultSpeed <= CHROME_MAX) settings.defaultSpeed = next.defaultSpeed;
    settingsLoaded = true;
    if (boost !== null && boost > settings.maxSpeed) {
      const player = getPlayer();
      if (player) setRate(player, settings.maxSpeed);
      else setBoost(settings.maxSpeed);
    }
  });

  addEventListener('yt-tools:set-rate', (e) => {
    const player = getPlayer();
    const rate = Number(e.detail);
    if (!player || !(rate > 0)) return;
    if (prompt) finishPrompt(rate);
    else setRate(player, rate);
  });

  addEventListener('yt-tools:get-rate', () => {
    const player = getPlayer();
    const detail = player ? String(currentRate(player)) : '';
    dispatchEvent(new CustomEvent('yt-tools:rate', { detail }));
  });
})();
