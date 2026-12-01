const form = document.querySelector('#open');
const input = document.querySelector('#link');
const status = document.querySelector('#status');
const library = document.querySelector('#library');
const empty = document.querySelector('#empty');
const libraryPage = document.querySelector('#library-page');
const libraryTitle = document.querySelector('#library-title');
const showLibrary = document.querySelector('#show-library');
const showListeningRoomButton = document.querySelector('#show-listening-room');
const showRecommendations = document.querySelector('#show-recommendations');
const recommendations = document.querySelector('#recommendations');
const recommendationHint = document.querySelector('#recommendation-hint');
const recommendationTracks = document.querySelector('#recommendation-tracks');
const savedTrackPage = document.querySelector('#saved-track-page');
const savedTrackArtwork = document.querySelector('#saved-track-artwork');
const savedTrackTitle = document.querySelector('#saved-track-title');
const savedTrackSource = document.querySelector('#saved-track-source');
const playSavedTrack = document.querySelector('#play-saved-track');
const player = document.querySelector('#player');
const miniArtwork = document.querySelector('#mini-artwork');
const miniTitle = document.querySelector('#mini-title');
const miniSave = document.querySelector('#mini-save');
const playbackBar = document.querySelector('#playback-bar');
const toggle = document.querySelector('#toggle');
const stop = document.querySelector('#stop');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const elapsed = document.querySelector('#elapsed');
const playbackProgress = document.querySelector('#progress');
const volume = document.querySelector('#volume');
let connectTimer;
let widgetController;
let soundIndex = 0;
let soundCount = 0;

const storageKey = 'cloud-deck-library';
const volumeStorageKey = 'cloud-deck-volume';
let active = null;
let currentTrackHref;
let selectedSavedTrack;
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

try {
  const storedVolume = localStorage.getItem(volumeStorageKey);
  if (storedVolume !== null) volume.value = storedVolume;
} catch {
  // Volume is still available for this session.
}

function label(url) {
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length === 1) return url.hostname + url.pathname;
  return parts.at(-1).replace(/-/g, ' ');
}

const listeningRoom = document.querySelector('#listening-room');
const recommendationTitle = document.querySelector('#recommendations-title');
let recommendationRequest = 0;

function showPage(page) {
  for (const [section, button] of [
    [listeningRoom, showListeningRoomButton],
    [recommendations, showRecommendations],
    [libraryPage, showLibrary],
    [savedTrackPage, null],
  ]) {
    section.hidden = section !== page;
    if (!button) continue;
    if (section.hidden) button.removeAttribute('aria-current');
    else button.setAttribute('aria-current', 'page');
  }
  if (page === savedTrackPage) showLibrary.setAttribute('aria-current', 'page');
  showRecommendations.setAttribute('aria-expanded', String(page === recommendations));
  ++recommendationRequest;
}

function showListeningRoom() {
  showPage(listeningRoom);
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

showListeningRoomButton.addEventListener('click', showListeningRoom);

showLibrary.addEventListener('click', () => {
  showPage(libraryPage);
  renderLibrary();
  libraryTitle.focus();
});

showRecommendations.addEventListener('click', () => {
  showPage(recommendations);
  recommendationTitle.focus();
  void renderRecommendations();
});

document.querySelector('#back-to-player').addEventListener('click', () => {
  showListeningRoom();
  showRecommendations.focus();
});

function updateMiniSave() {
  const isSaved = saved.includes(currentTrackHref);
  const action = isSaved ? 'Remove from library' : 'Save to library';
  miniSave.disabled = !currentTrackHref;
  miniSave.textContent = isSaved ? '♥' : '♡';
  miniSave.title = action;
  miniSave.setAttribute('aria-label', action);
}

function renderLibrary() {
  updateTransport();
  updateMiniSave();
  if (!recommendations.hidden) renderRecommendations();
  if (libraryPage.hidden) return;
  library.replaceChildren();
  empty.hidden = saved.length > 0;

  for (const href of saved) {
    const url = new URL(href);
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.className = 'library-card';
    button.title = href;
    const cover = document.createElement('span');
    cover.className = 'recommendation-cover';
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    image.addEventListener('load', () => image.classList.add('loaded'));
    cover.append(image);
    const title = document.createElement('span');
    title.textContent = label(url);
    button.append(cover, title);
    if (url.hostname === 'soundcloud.com' || url.hostname === 'www.soundcloud.com') {
      void getSoundCloudPage('artwork', url.pathname.replace(/\/$/, '')).then((artwork) => {
        if (artwork && item.isConnected) image.src = artwork;
      });
    }
    if (selectedSavedTrack?.href === href) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => {
      showPage(savedTrackPage);
      selectedSavedTrack = url;
      library.querySelector('[aria-current]')?.removeAttribute('aria-current');
      button.setAttribute('aria-current', 'true');
      savedTrackTitle.textContent = label(url);
      savedTrackSource.href = url.href;
      savedTrackArtwork.classList.remove('loaded');
      savedTrackArtwork.removeAttribute('src');
      const cover = url.href === active?.href && miniArtwork.getAttribute('src');
      if (cover) {
        savedTrackArtwork.src = cover;
      } else if (url.hostname === 'soundcloud.com' || url.hostname === 'www.soundcloud.com') {
        void getSoundCloudPage('artwork', url.pathname.replace(/\/$/, '')).then((image) => {
          if (image && selectedSavedTrack === url) savedTrackArtwork.src = image;
        });
      }
      savedTrackTitle.focus();
    });
    item.append(button);
    library.append(item);
  }
}

savedTrackArtwork.addEventListener('load', () => savedTrackArtwork.classList.add('loaded'));
savedTrackArtwork.addEventListener('error', () => savedTrackArtwork.classList.remove('loaded'));

playSavedTrack.addEventListener('click', () => {
  if (selectedSavedTrack?.href === active?.href) {
    if (!toggle.disabled) widgetController.play();
    return;
  }
  if (selectedSavedTrack) openTrack(selectedSavedTrack, true);
});

function setPlaying(playing) {
  playbackBar.classList.toggle('playing', playing);
  toggle.textContent = playing ? '❚❚' : '▶';
  toggle.title = playing ? 'Pause' : 'Play';
  toggle.setAttribute('aria-label', toggle.title);
}

function updateProgress(event) {
  const seconds = Math.floor((event.currentPosition || 0) / 1000);
  elapsed.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  const progress = Math.max(0, Math.min(1, event.relativePosition || 0));
  playbackProgress.value = progress;
}

function adjacentSaved(direction) {
  if (!saved.length) return;
  const index = saved.indexOf(active?.href);
  if (index < 0) return direction > 0 ? saved[0] : saved.at(-1);
  return saved[(index + direction + saved.length) % saved.length];
}

function updateTransport() {
  stop.disabled = toggle.disabled;
  const previousHref = adjacentSaved(-1);
  const nextHref = adjacentSaved(1);
  previous.disabled = toggle.disabled || !(soundIndex > 0 || (previousHref && previousHref !== active?.href));
  next.disabled = toggle.disabled || !(soundIndex + 1 < soundCount || (nextHref && nextHref !== active?.href));
}

function moveTrack(direction) {
  const targetIndex = soundIndex + direction;
  if (targetIndex >= 0 && targetIndex < soundCount) {
    widgetController.skip(targetIndex);
    return;
  }
  const href = adjacentSaved(direction);
  if (href && href !== active?.href) openTrack(new URL(href), true);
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
      miniTitle.textContent = sound?.title || label(active);
      currentTrackHref = parseLink(sound?.permalink_url)?.href || active.href;
      updateMiniSave();
      const url = typeof image === 'string' && /^https:\/\/i[1-4]\.sndcdn\.com\//.test(image) ? image : '';
      if (url !== (miniArtwork.getAttribute('src') || '')) {
        miniArtwork.hidden = true;
        if (url) miniArtwork.src = url;
        else miniArtwork.removeAttribute('src');
      }
    });
  }

  let currentSoundIndex;
  let failed = false;
  function updateSound() {
    controller.getCurrentSoundIndex((index) => {
      if (widgetController !== controller || index === currentSoundIndex) return;
      currentSoundIndex = index;
      soundIndex = index;
      updateTransport();
      updateArtwork();
    });
  }

  bind(events.READY, () => {
    if (failed) return;
    clearTimeout(connectTimer);
    controller.setVolume(volume.valueAsNumber);
    toggle.disabled = false;
    updateTransport();
    status.textContent = '';
    updateArtwork();
    updateSound();
    controller.getSounds((sounds) => {
      if (widgetController !== controller || !Array.isArray(sounds)) return;
      soundCount = sounds.length;
      updateTransport();
    });
  });
  bind(events.PLAY, () => {
    setPlaying(true);
    updateSound();
  });
  bind(events.PAUSE, () => setPlaying(false));
  bind(events.FINISH, () => {
    setPlaying(false);
    // The widget may advance within a playlist before getSounds returns.
    const finishedIndex = currentSoundIndex;
    controller.getSounds((sounds) => {
      if (widgetController !== controller || !Array.isArray(sounds)) return;
      if (sounds.length === 1 || (sounds.length > 1 && finishedIndex === sounds.length - 1)) {
        const href = adjacentSaved(1);
        if (href) openTrack(new URL(href), true);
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
    updateTransport();
    status.textContent = 'SoundCloud couldn’t play this link. Try opening the link on SoundCloud.';
  });
}

miniArtwork.addEventListener('load', () => {
  miniArtwork.hidden = false;
  if (selectedSavedTrack?.href === active?.href && !savedTrackArtwork.hasAttribute('src')) {
    savedTrackArtwork.src = miniArtwork.src;
  }
});
miniArtwork.addEventListener('error', () => { miniArtwork.hidden = true; });
toggle.addEventListener('click', () => widgetController?.toggle());
volume.addEventListener('input', () => {
  if (!toggle.disabled) widgetController.setVolume(volume.valueAsNumber);
});
volume.addEventListener('change', () => {
  try {
    localStorage.setItem(volumeStorageKey, volume.value);
  } catch {
    // Keep the selected volume even when storage is unavailable.
  }
});
document.addEventListener('keydown', (event) => {
  if (event.code !== 'Space' || event.defaultPrevented || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || toggle.disabled) return;
  if (event.target.isContentEditable || event.target.closest('input, textarea, select')) return;
  // Keep keyboard activation for controls reached by Tab.
  if (event.target !== toggle && event.target.closest('button:focus-visible, a:focus-visible')) return;
  event.preventDefault();
  if (!event.repeat) toggle.click();
});
stop.addEventListener('click', () => {
  widgetController.pause();
  widgetController.seekTo(0);
  setPlaying(false);
  updateProgress({});
});
previous.addEventListener('click', () => moveTrack(-1));
next.addEventListener('click', () => moveTrack(1));

function openTrack(url, autoplay = false) {
  clearTimeout(connectTimer);
  widgetController = null;
  toggle.disabled = true;
  soundIndex = 0;
  soundCount = 0;
  setPlaying(false);
  updateProgress({});
  miniArtwork.hidden = true;
  miniArtwork.removeAttribute('src');
  active = url;
  currentTrackHref = url.href;
  miniTitle.textContent = label(url);
  input.value = url.href;
  status.textContent = '';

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
      status.textContent = 'The desktop controls couldn’t connect. Try reopening the link.';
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

miniSave.addEventListener('click', () => {
  if (currentTrackHref) updateLibrary(currentTrackHref);
});

renderLibrary();
