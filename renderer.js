const form = document.querySelector('#open');
const input = document.querySelector('#link');
const status = document.querySelector('#status');
const library = document.querySelector('#library');
const empty = document.querySelector('#empty');
const showRecommendations = document.querySelector('#show-recommendations');
const recommendations = document.querySelector('#recommendations');
const recommendationHint = document.querySelector('#recommendation-hint');
const recommendationTracks = document.querySelector('#recommendation-tracks');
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

const listeningRoom = document.querySelector('#listening-room');
const recommendationTitle = document.querySelector('#recommendations-title');
let recommendationRequest = 0;

function showListeningRoom() {
  recommendations.hidden = true;
  listeningRoom.hidden = false;
  showRecommendations.setAttribute('aria-expanded', 'false');
  ++recommendationRequest;
}

function trackKey(url) {
  return url.pathname.replace(/\/$/, '').toLowerCase();
}

const soundcloudPages = new Map();

function getSoundCloudPage(kind, path) {
  const key = kind + ':' + path;
  if (!soundcloudPages.has(key)) {
    const request = window.cloudDeck.soundcloudPage(kind, path).catch(() => {
      soundcloudPages.delete(key);
      return '';
    });
    soundcloudPages.set(key, request);
  }
  return soundcloudPages.get(key);
}

function addRecommendation(track) {
  const item = document.createElement('li');
  item.dataset.track = trackKey(track.url);
  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'recommendation-play';
  play.addEventListener('click', () => {
    showListeningRoom();
    openTrack(track.url, true);
    input.focus();
  });
  const cover = document.createElement('span');
  cover.className = 'recommendation-cover';
  const image = document.createElement('img');
  image.alt = '';
  image.loading = 'lazy';
  image.addEventListener('load', () => { image.classList.add('loaded'); });
  cover.append(image);

  const title = document.createElement('strong');
  title.textContent = track.title;
  const artist = document.createElement('small');
  artist.textContent = track.artist;
  play.append(cover, title, artist);

  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'recommendation-save';
  add.textContent = 'Save';
  add.setAttribute('aria-label', 'Save ' + track.title + ' to library');
  add.addEventListener('click', () => {
    if (!updateLibrary(track.url.href)) return;
    (recommendationTracks.querySelector('.recommendation-save') || recommendationTitle).focus();
  });

  item.append(play, add);
  recommendationTracks.append(item);
  void getSoundCloudPage('artwork', track.url.pathname).then((artworkUrl) => {
    if (artworkUrl && item.isConnected) image.src = artworkUrl;
  });
}

async function renderRecommendations() {
  const request = ++recommendationRequest;
  const savedUrls = saved.map((href) => new URL(href));
  const savedPaths = new Set(savedUrls.map(trackKey));
  const publicPaths = savedUrls
    .filter((url) => ['soundcloud.com', 'www.soundcloud.com'].includes(url.hostname))
    .map(trackKey);
  const artists = [...new Set(publicPaths.map((path) => '/' + path.split('/')[1]))].slice(0, 6);
  const seeds = [...new Set(publicPaths.filter((path) => path.split('/').length === 3))].slice(0, 6);
  const sources = [
    ...artists.map((path) => getSoundCloudPage('artist', path)),
    ...seeds.map((path) => getSoundCloudPage('related', path)),
  ];

  for (const card of [...recommendationTracks.children]) {
    if (savedPaths.has(card.dataset.track)) card.remove();
  }

  if (!sources.length) {
    recommendationTracks.replaceChildren();
    recommendationHint.textContent = 'Save a track or playlist using its full SoundCloud link to get recommendations.';
    return;
  }

  recommendationHint.textContent = 'Finding songs based on your saved music…';
  const pages = await Promise.all(sources);
  if (request !== recommendationRequest) return;

  const seen = new Set([...savedPaths, ...Array.from(recommendationTracks.children, (card) => card.dataset.track)]);
  function appendTracks(listings) {
    for (const page of listings) {
      if (recommendationTracks.children.length >= 20) return;
      const markup = document.createElement('template');
      markup.innerHTML = page;
      for (const heading of markup.content.querySelectorAll('article h2[itemprop="name"]')) {
        const link = heading.querySelector('a[itemprop="url"]');
        const path = link?.getAttribute('href');
        if (!path || !/^\/[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(path)) continue;
        const url = parseLink('https://soundcloud.com' + path);
        const title = link.textContent.trim();
        if (!url || !title || seen.has(trackKey(url))) continue;
        seen.add(trackKey(url));
        const artist = heading.querySelector('a:not([itemprop])')?.textContent.trim() || path.split('/')[1];
        addRecommendation({ url, title, artist });
        if (recommendationTracks.children.length >= 20) return;
      }
    }
  }

  appendTracks(pages);
  if (recommendationTracks.children.length < 20) {
    const relatedSeeds = [...recommendationTracks.children].slice(0, 3);
    const related = await Promise.all(relatedSeeds.map((card) => getSoundCloudPage('related', card.dataset.track)));
    if (request !== recommendationRequest) return;
    appendTracks(related);
  }

  const count = recommendationTracks.children.length;
  recommendationHint.textContent = count
    ? count === 20 ? 'Based on your saved music.' : `${count} recommendations available from your saved music.`
    : pages.some(Boolean) ? 'No new songs found for your saved music.' : 'SoundCloud listings are unavailable. Try again in a moment.';
}

showRecommendations.addEventListener('click', () => {
  listeningRoom.hidden = true;
  recommendations.hidden = false;
  showRecommendations.setAttribute('aria-expanded', 'true');
  recommendationTitle.focus();
  void renderRecommendations();
});

document.querySelector('#back-to-player').addEventListener('click', () => {
  showListeningRoom();
  showRecommendations.focus();
});

function renderLibrary() {
  if (!recommendations.hidden) renderRecommendations();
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
    button.addEventListener('click', () => {
      showListeningRoom();
      openTrack(url);
    });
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

function updateLibrary(href) {
  const removing = saved.includes(href);
  const next = removing ? saved.filter((value) => value !== href) : [href, ...saved];
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    const message = 'Could not update your library.';
    (recommendations.hidden ? status : recommendationHint).textContent = message;
    return false;
  }

  saved = next;
  status.textContent = removing ? 'Removed from your library.' : 'Saved to your library.';
  renderLibrary();
  return true;
}

save.addEventListener('click', () => updateLibrary(active.href));

renderLibrary();
