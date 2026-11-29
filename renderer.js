const form = document.querySelector('#open');
const input = document.querySelector('#link');
const status = document.querySelector('#status');
const library = document.querySelector('#library');
const empty = document.querySelector('#empty');
const save = document.querySelector('#save');
const player = document.querySelector('#player');
const stage = document.querySelector('#stage');
const artwork = document.querySelector('#artwork');
const toggle = document.querySelector('#toggle');
const elapsed = document.querySelector('#elapsed');
const widgetControls = document.querySelector('#widget-controls');
const showWidget = document.querySelector('#show-widget');
const visualizer = document.querySelector('#visualizer');
const bars = Array.from({ length: 48 }, (_, index) => {
  const bar = document.createElement('span');
  const height = 12 + Math.abs(Math.sin(index * 2.13) * Math.cos(index * .23)) * 42;
  bar.style.setProperty('--height', height + 'px');
  bar.style.setProperty('--delay', -(index % 11) * 70 + 'ms');
  return bar;
});
visualizer.append(...bars);
let connectTimer;
let widgetController;

const storageKey = 'cloud-deck-library';
let active = null;
let saved = [];

function parseLink(value) {
  try {
    const url = new URL(value);
    const publicHosts = ['soundcloud.com', 'www.soundcloud.com'];
    const shortHosts = ['on.soundcloud.com', 'snd.sc'];
    const parts = url.pathname.split('/').filter(Boolean);
    const validPath = publicHosts.includes(url.hostname)
      ? parts.length === 2 || (parts.length === 3 && parts[1] === 'sets')
      : shortHosts.includes(url.hostname) && parts.length >= 1;
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !validPath) return null;
    return url;
  } catch {
    return null;
  }
}

try {
  const stored = JSON.parse(localStorage.getItem(storageKey) || '[]');
  if (Array.isArray(stored)) saved = stored.filter((value) => typeof value === 'string' && parseLink(value));
} catch {
  status.textContent = 'Could not read your saved library.';
}

function label(url) {
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length === 1) return url.hostname + url.pathname;
  return parts.at(-1).replace(/-/g, ' ');
}

function renderLibrary() {
  library.replaceChildren();
  empty.hidden = saved.length > 0;
  save.textContent = saved.includes(active?.href) ? 'Remove from library' : 'Save to library';

  for (const href of saved) {
    const url = new URL(href);
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.textContent = label(url);
    button.title = href;
    if (active?.href === href) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => openTrack(url));
    item.append(button);
    library.append(item);
  }
}

function setWidgetVisible(visible) {
  widgetControls.classList.toggle('expanded', visible);
  showWidget.setAttribute('aria-expanded', String(visible));
}

showWidget.addEventListener('click', () => setWidgetVisible(!widgetControls.classList.contains('expanded')));

function setPlaying(playing) {
  stage.classList.toggle('playing', playing);
  toggle.textContent = playing ? 'Pause' : 'Play';
}

function updateProgress(event) {
  const seconds = Math.floor((event.currentPosition || 0) / 1000);
  elapsed.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  const progress = Math.max(0, Math.min(1, event.relativePosition || 0));
  bars.forEach((bar, index) => bar.classList.toggle('played', index < progress * bars.length));
}

function playNextSaved() {
  const index = saved.indexOf(active.href);
  const next = saved[index + 1] ?? saved[0];
  if (next) openTrack(new URL(next), true);
}

function connectWidget(frame) {
  const controller = window.SC.Widget(frame);
  const events = window.SC.Widget.Events;
  widgetController = controller;

  function bind(event, callback) {
    controller.bind(event, (data) => {
      if (widgetController === controller) callback(data);
    });
  }

  function updateArtwork() {
    controller.getCurrentSound((sound) => {
      if (widgetController !== controller) return;
      const image = sound?.artwork_url || sound?.user?.avatar_url;
      artwork.hidden = true;
      if (typeof image === 'string' && /^https:\/\/i[1-4]\.sndcdn\.com\//.test(image)) {
        artwork.src = image.replace(/-large(\.[a-z]+)(?=$|\?)/i, '-t500x500$1');
      } else {
        artwork.removeAttribute('src');
      }
    });
  }

  let currentSoundIndex;
  let failed = false;
  function onPlay() {
    setPlaying(true);
    controller.getCurrentSoundIndex((index) => {
      if (widgetController !== controller || index === currentSoundIndex) return;
      currentSoundIndex = index;
      updateArtwork();
    });
  }

  bind(events.READY, () => {
    if (failed) return;
    clearTimeout(connectTimer);
    toggle.disabled = false;
    status.textContent = '';
    updateArtwork();
  });
  bind(events.PLAY, onPlay);
  bind(events.PAUSE, () => setPlaying(false));
  bind(events.FINISH, () => {
    setPlaying(false);
    // The widget may advance within a playlist before getSounds returns.
    const finishedIndex = currentSoundIndex;
    controller.getSounds((sounds) => {
      if (widgetController !== controller || !Array.isArray(sounds)) return;
      if (sounds.length === 1 || (sounds.length > 1 && finishedIndex === sounds.length - 1)) {
        playNextSaved();
      }
    });
  });
  bind(events.PLAY_PROGRESS, updateProgress);
  bind(events.SEEK, updateProgress);
  bind(events.ERROR, () => {
    failed = true;
    clearTimeout(connectTimer);
    setPlaying(false);
    toggle.disabled = true;
    setWidgetVisible(true);
    status.textContent = 'SoundCloud couldn’t play this link. Try the SoundCloud controls or open the original link.';
  });
}

artwork.addEventListener('load', () => { artwork.hidden = false; });
artwork.addEventListener('error', () => { artwork.hidden = true; });
toggle.addEventListener('click', () => widgetController?.toggle());

function openTrack(url, autoplay = false) {
  clearTimeout(connectTimer);
  widgetController = null;
  toggle.disabled = true;
  setPlaying(false);
  updateProgress({});
  artwork.hidden = true;
  artwork.removeAttribute('src');
  stage.hidden = false;
  document.querySelector('#placeholder').hidden = true;
  widgetControls.hidden = false;
  setWidgetVisible(false);
  active = url;
  input.value = url.href;
  status.textContent = '';
  document.querySelector('#current').textContent = label(url);
  document.querySelector('#source').href = url.href;
  document.querySelector('#actions').hidden = false;

  const widget = new URL('https://w.soundcloud.com/player/');
  widget.search = new URLSearchParams({
    url: url.href,
    auto_play: String(autoplay),
    color: '#f03b8d',
    show_comments: 'false',
    show_artwork: 'true',
  });
  const frame = document.createElement('iframe');
  frame.title = 'SoundCloud audio player';
  frame.src = widget.href;
  frame.allow = 'autoplay';
  frame.height = url.pathname.includes('/sets/') || url.hostname !== 'soundcloud.com' && url.hostname !== 'www.soundcloud.com' ? '360' : '166';
  player.replaceChildren(frame);
  const deadline = Date.now() + 10000;
  function waitForWidget() {
    if (window.SC?.Widget && !widgetController) connectWidget(frame);
    if (!toggle.disabled) return;
    if (Date.now() < deadline) {
      connectTimer = setTimeout(waitForWidget, 150);
    } else {
      setWidgetVisible(true);
      status.textContent = 'The desktop controls couldn’t connect. Try the SoundCloud controls below.';
    }
  }
  waitForWidget();
  renderLibrary();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const url = parseLink(input.value);
  if (!url) {
    status.textContent = 'Enter an HTTPS link to a SoundCloud track or playlist.';
    return;
  }

  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (key.startsWith('utm_') || key === 'si') url.searchParams.delete(key);
  }
  openTrack(url);
});

save.addEventListener('click', () => {
  const next = saved.includes(active.href)
    ? saved.filter((href) => href !== active.href)
    : [active.href, ...saved];
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
    saved = next;
    status.textContent = saved.includes(active.href) ? 'Saved to your library.' : 'Removed from your library.';
    renderLibrary();
  } catch {
    status.textContent = 'Could not update your library.';
  }
});

renderLibrary();
