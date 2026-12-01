const form = document.querySelector('#open');
const input = document.querySelector('#link');
const status = document.querySelector('#status');
const library = document.querySelector('#library');
const empty = document.querySelector('#empty');
const libraryPage = document.querySelector('#library-page');
const libraryTitle = document.querySelector('#library-title');
const showLibrary = document.querySelector('#show-library');
const showMyWave = document.querySelector('#show-my-wave');
const myWave = document.querySelector('#my-wave');
const waveTitle = document.querySelector('#my-wave-title');
const playWave = document.querySelector('#play-wave');
const waveStatus = document.querySelector('#wave-status');
const showListeningRoomButton = document.querySelector('#show-listening-room');
const showRecommendations = document.querySelector('#show-recommendations');
const recommendations = document.querySelector('#recommendations');
const recommendationHint = document.querySelector('#recommendation-hint');
const recommendationTracks = document.querySelector('#recommendation-tracks');
const forYou = document.querySelector('#for-you');
const collections = [
  { id: 'daily-drops', limit: 6, list: document.querySelector('#daily-drops'), empty: document.querySelector('#daily-drops-empty') },
  { id: 'weekly-wave', limit: 12, list: document.querySelector('#weekly-wave'), empty: document.querySelector('#weekly-wave-empty') },
];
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
const historyStorageKey = 'cloud-deck-listening-history';
const collectionStorageKey = 'cloud-deck-recommendation-collections';
const historyLimit = 30;
let listeningHistory = [];
let active = null;
let currentTrackHref;
let selectedSavedTrack;
let saved = [];
let waveQueue = null;
let waveIndex = 0;
let waveRequest = 0;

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

try {
  const stored = JSON.parse(localStorage.getItem(historyStorageKey) || '[]');
  if (Array.isArray(stored)) {
    listeningHistory = stored.filter((href) => publicMusicPath(parseLink(href), true)).slice(0, historyLimit);
  }
} catch {
  // Listening history can still be kept for this session.
}

function label(url) {
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length === 1) return url.hostname + url.pathname;
  return parts.at(-1).replace(/-/g, ' ');
}

const listeningRoom = document.querySelector('#listening-room');
const recommendationTitle = document.querySelector('#recommendations-title');
let recommendationRequest = 0;
let recommendationRefreshTimer;

for (const collection of collections) {
  try {
    const snapshot = JSON.parse(localStorage.getItem(collectionStorageKey + ':' + collection.id));
    if (typeof snapshot?.period !== 'string' || !Array.isArray(snapshot.tracks)) continue;
    collection.period = snapshot.period;
    collection.tracks = snapshot.tracks.flatMap((track) => {
      const url = parseLink(track?.url);
      if (!publicMusicPath(url, true) || typeof track.title !== 'string' ||
          typeof track.artist !== 'string' || typeof track.reason !== 'string') return [];
      return [{ url, title: track.title, artist: track.artist, reason: track.reason }];
    }).slice(0, collection.limit);
  } catch {
    // Rebuild the collection when its stored data is unavailable.
  }
}

function showPage(page) {
  for (const [section, button] of [
    [listeningRoom, showListeningRoomButton],
    [recommendations, showRecommendations],
    [libraryPage, showLibrary],
    [myWave, showMyWave],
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
  clearTimeout(recommendationRefreshTimer);
}

function showListeningRoom() {
  showPage(listeningRoom);
}

function trackKey(url) {
  return url.pathname.replace(/\/$/, '').toLowerCase();
}

function publicMusicPath(url, trackOnly = false) {
  if (!url || !['soundcloud.com', 'www.soundcloud.com'].includes(url.hostname) ||
      url.searchParams.has('secret_token')) return null;
  const path = url.pathname.replace(/\/$/, '');
  const track = /^\/[a-z0-9_-]{1,100}\/[a-z0-9_-]{1,200}$/i.test(path);
  const playlist = /^\/[a-z0-9_-]{1,100}\/sets\/[a-z0-9_-]{1,200}$/i.test(path);
  return track || (!trackOnly && playlist) ? path : null;
}

function recordListen(url) {
  const path = publicMusicPath(url, true);
  if (!path) return;
  const href = 'https://soundcloud.com' + path;
  if (listeningHistory[0]?.toLowerCase() === href.toLowerCase()) return;
  listeningHistory = [href, ...listeningHistory.filter((value) => value.toLowerCase() !== href.toLowerCase())]
    .slice(0, historyLimit);
  try {
    localStorage.setItem(historyStorageKey, JSON.stringify(listeningHistory));
  } catch {
    // Keep the history in memory when storage is unavailable.
  }
  if (!recommendations.hidden) void renderRecommendations();
}

const soundcloudPages = new Map();

function getSoundCloudPage(kind, path) {
  const key = kind + ':' + path;
  const cached = soundcloudPages.get(key);
  if (cached && Date.now() < cached.expires) return cached.request;

  const request = window.cloudDeck.soundcloudPage(kind, path).catch(() => '').then((page) => {
    if (!page && soundcloudPages.get(key)?.request === request) soundcloudPages.delete(key);
    return page;
  });
  const expires = kind === 'artwork' ? Infinity : Date.now() + 60 * 60 * 1000;
  soundcloudPages.set(key, { request, expires });
  if (soundcloudPages.size > 160) soundcloudPages.delete(soundcloudPages.keys().next().value);
  return request;
}

function recommendationPeriods(now) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = new Date(today);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  return [today.toDateString(), monday.toDateString()];
}

function updateCollection(collection, period, ranked, reserved, limit) {
  if (collection.period === period && collection.tracks?.length) return;
  const previous = new Set(collection.tracks?.map((track) => trackKey(track.url)));
  const available = ranked.filter((track) => !reserved.has(trackKey(track.url)));
  const fresh = available.filter((track) => !previous.has(trackKey(track.url)));
  const repeat = available.filter((track) => previous.has(trackKey(track.url)));
  const tracks = [...fresh, ...repeat].slice(0, limit)
    .map(({ url, title, artist, reason }) => ({ url, title, artist, reason }));
  if (!tracks.length) return;

  collection.period = period;
  collection.tracks = tracks;
  try {
    localStorage.setItem(collectionStorageKey + ':' + collection.id, JSON.stringify({ period, tracks }));
  } catch {
    // Keep the collection stable in memory for this session.
  }
}

function renderCollection(list, tracks, savedPaths, keepSaved = false) {
  const focused = document.activeElement;
  const focusedTrack = list.contains(focused) ? focused.closest('li').dataset.track : null;
  const action = focused?.classList.contains('recommendation-save') ? '.recommendation-save:enabled' : '.recommendation-play';
  list.replaceChildren();
  for (const track of tracks) addRecommendation(list, track, keepSaved, savedPaths.has(trackKey(track.url)));

  if (focusedTrack) {
    const replacement = [...list.children].find((card) => card.dataset.track === focusedTrack);
    (replacement?.querySelector(action) || replacement?.querySelector('.recommendation-play') ||
      list.querySelector(action) || recommendationTitle).focus();
  }
}

function addRecommendation(list, track, keepSaved, isSaved) {
  const item = document.createElement('li');
  item.dataset.track = trackKey(track.url);
  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'recommendation-play';
  play.addEventListener('click', () => {
    if (currentTrackHref && publicMusicPath(new URL(currentTrackHref), true)?.toLowerCase() === trackKey(track.url) && !toggle.disabled) {
      widgetController.play();
      return;
    }
    openTrack(track.url, true);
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
  const reason = document.createElement('small');
  reason.className = 'recommendation-reason';
  reason.textContent = track.reason;
  play.append(cover, title, artist, reason);

  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'recommendation-save';
  add.textContent = isSaved ? 'Saved' : 'Save';
  add.disabled = isSaved;
  add.setAttribute('aria-label', isSaved ? track.title + ' is saved' : 'Save ' + track.title + ' to library');
  add.addEventListener('click', () => {
    if (!updateLibrary(track.url.href)) return;
    if (keepSaved) {
      add.textContent = 'Saved';
      add.setAttribute('aria-label', track.title + ' is saved');
      add.disabled = true;
      play.focus();
      return;
    }
    const nextCard = item.nextElementSibling || item.previousElementSibling;
    item.remove();
    (nextCard?.querySelector('.recommendation-save') || recommendationTitle).focus();
  });

  item.append(play, add);
  list.append(item);
  void getSoundCloudPage('artwork', track.url.pathname).then((artworkUrl) => {
    if (artworkUrl && item.isConnected) image.src = artworkUrl;
  });
}

function listedTracks(page) {
  const markup = document.createElement('template');
  markup.innerHTML = page;
  const tracks = new Map();
  for (const heading of markup.content.querySelectorAll('article h2[itemprop="name"]')) {
    const link = heading.querySelector('a[itemprop="url"]');
    const path = link?.getAttribute('href');
    if (!path || !/^\/[a-z0-9_-]{1,100}\/[a-z0-9_-]{1,200}$/i.test(path)) continue;
    const key = path.toLowerCase();
    const title = link.textContent.trim();
    if (!title || tracks.has(key)) continue;
    const uploader = key.split('/')[1];
    const artist = heading.querySelector('a:not([itemprop])')?.textContent.trim() || uploader;
    tracks.set(key, { url: new URL('https://soundcloud.com' + path), title, artist, uploader });
  }
  return tracks;
}

async function findRecommendations(onSearch = () => {}) {
  const savedUrls = saved.map((href) => new URL(href));
  const recentUrls = listeningHistory.map((href) => new URL(href));
  const currentUrl = parseLink(currentTrackHref);
  const excluded = new Set([...savedUrls, ...recentUrls, currentUrl]
    .filter((url) => publicMusicPath(url, true)).map(trackKey));
  const savedPaths = new Set(savedUrls.filter((url) => publicMusicPath(url, true)).map(trackKey));
  const sources = new Map();

  function addSource(kind, path, weight, reason) {
    const key = kind + ':' + path.toLowerCase();
    const existing = sources.get(key);
    if (existing) {
      if (weight > existing.weight) existing.reason = reason;
      existing.weight = Math.max(weight, existing.weight);
      return;
    }
    sources.set(key, { kind, path, weight, reason });
  }

  for (const [urls, weight, description] of [
    [recentUrls, 5, 'Because you played'],
    [savedUrls, 4, 'Because you saved'],
  ]) {
    const paths = [...new Set(urls.map((url) => publicMusicPath(url)).filter(Boolean))].slice(0, 5);
    for (const path of paths) {
      const [, artist, track] = path.split('/');
      if (publicMusicPath(new URL('https://soundcloud.com' + path), true)) {
        addSource('related', path, weight, description + ' ' + track.replace(/-/g, ' '));
      }
      addSource('artist', '/' + artist, weight - 2, 'More from ' + artist.replace(/-/g, ' '));
    }
  }

  if (sources.size) onSearch();
  const pages = await Promise.all([...sources.values()].map(async (source) => ({
    ...source, page: await getSoundCloudPage(source.kind, source.path),
  })));

  const candidates = new Map();
  for (const { page, weight, reason } of pages) {
    let position = 0;
    for (const [key, track] of listedTracks(page)) {
      const contribution = weight / (1 + position++ / 10);
      if (excluded.has(key)) continue;
      const existing = candidates.get(key);
      if (existing) {
        existing.score += contribution;
        if (contribution > existing.bestContribution) {
          existing.reason = reason;
          existing.bestContribution = contribution;
        }
      } else {
        candidates.set(key, { ...track, reason, score: contribution, bestContribution: contribution });
      }
    }
  }

  const ranked = [];
  const uploaderCounts = new Map();
  for (const track of [...candidates.values()].sort((a, b) => b.score - a.score)) {
    const count = uploaderCounts.get(track.uploader) || 0;
    if (count >= 4) continue;
    ranked.push(track);
    uploaderCounts.set(track.uploader, count + 1);
  }

  return { ranked, savedPaths, hasSources: sources.size > 0, hasListings: pages.some(({ page }) => page) };
}

async function renderRecommendations() {
  const request = ++recommendationRequest;
  clearTimeout(recommendationRefreshTimer);
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  recommendationRefreshTimer = setTimeout(() => void renderRecommendations(), tomorrow - now);
  const periods = recommendationPeriods(now);
  const { ranked, savedPaths, hasSources, hasListings } = await findRecommendations(() => {
    recommendationHint.textContent = 'Finding tracks for you…';
  });
  if (request !== recommendationRequest) return;

  const reserved = new Set();
  for (const [index, collection] of collections.entries()) {
    if (collection.period !== periods[index]) continue;
    for (const track of collection.tracks) reserved.add(trackKey(track.url));
  }

  for (const [index, collection] of collections.entries()) {
    const other = collections[1 - index];
    const bothNeedPicks = other.period !== periods[1 - index] || !other.tracks?.length;
    const limit = bothNeedPicks ? Math.min(collection.limit, Math.ceil(ranked.length / 3)) : collection.limit;
    updateCollection(collection, periods[index], ranked, reserved, limit);
    const tracks = collection.period === periods[index] ? collection.tracks : [];
    renderCollection(collection.list, tracks, savedPaths, true);
    collection.empty.hidden = tracks.length > 0;
    for (const track of tracks) reserved.add(trackKey(track.url));
  }

  const forYouTracks = ranked.filter((track) => !reserved.has(trackKey(track.url))).slice(0, 20);
  forYou.hidden = !forYouTracks.length;
  renderCollection(recommendationTracks, forYouTracks, savedPaths);
  recommendationHint.textContent = reserved.size || forYouTracks.length
    ? 'Picked from your listening and saved library.'
    : !hasSources ? 'Play or save a SoundCloud track to start getting recommendations.'
      : hasListings ? 'No new tracks found. Try playing or saving a different artist.'
        : 'SoundCloud listings are unavailable. Reopen Recommendations to try again.';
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

showMyWave.addEventListener('click', () => {
  showPage(myWave);
  waveTitle.focus();
});

playWave.addEventListener('click', async () => {
  if (waveQueue) {
    if (!toggle.disabled) widgetController.toggle();
    return;
  }

  const request = ++waveRequest;
  playWave.disabled = true;
  waveStatus.textContent = 'Building your mix…';
  try {
    const [recommendations, ...discoveryPages] = await Promise.all([
      findRecommendations(),
      ...['/electronic', '/hip-hop', '/indie'].map((tag) => getSoundCloudPage('discovery', tag)),
    ]);
    if (request !== waveRequest) return;

    const savedUrls = saved.map((href) => new URL(href));
    for (let index = savedUrls.length - 1; index > 0; index--) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [savedUrls[index], savedUrls[swapIndex]] = [savedUrls[swapIndex], savedUrls[index]];
    }
    const periods = recommendationPeriods(new Date());
    const cachedPicks = collections.flatMap((collection, index) =>
      collection.period === periods[index] ? collection.tracks : []);
    const recentPaths = new Set(listeningHistory.map((href) => trackKey(new URL(href))));
    const recommended = [...recommendations.ranked, ...cachedPicks]
      .filter(({ url }) => !recentPaths.has(trackKey(url))).map(({ url }) => url);
    const discoveryLists = discoveryPages.map((page) => [...listedTracks(page).values()]);
    const discovered = [];
    for (let index = 0; index < Math.max(...discoveryLists.map((list) => list.length)); index++) {
      for (const list of discoveryLists) {
        const track = list[index];
        if (track && !recentPaths.has(trackKey(track.url))) discovered.push(track.url);
      }
    }

    const keyFor = (url) => publicMusicPath(url) ? trackKey(url) : url.href;
    const seen = new Set();
    const queue = [];
    const groups = [savedUrls, recommended.slice(0, 20), discovered];
    for (let index = 0; index < Math.max(...groups.map((group) => group.length)); index++) {
      for (const group of groups) {
        const url = group[index];
        if (!url || seen.has(keyFor(url))) continue;
        seen.add(keyFor(url));
        queue.push(url);
      }
    }
    if (!queue.length) {
      waveStatus.textContent = 'No tracks available right now. Try again or add music to your library.';
      return;
    }
    waveQueue = queue;
    waveIndex = 0;
    openTrack(waveQueue[waveIndex], true, true);
  } catch {
    if (request === waveRequest) waveStatus.textContent = 'Couldn’t build your mix. Try again.';
  } finally {
    if (request === waveRequest) updateWaveButton();
  }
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

function renderLibrary(refreshRecommendations = true) {
  updateTransport();
  updateMiniSave();
  if (refreshRecommendations && !recommendations.hidden) void renderRecommendations();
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
  updateWaveButton();
}

function updateWaveButton() {
  const playing = Boolean(waveQueue && playbackBar.classList.contains('playing'));
  const label = waveQueue ? (playing ? 'Pause My Wave' : 'Resume My Wave') : 'Start My Wave';
  myWave.classList.toggle('playing', playing);
  playWave.textContent = playing ? '❚❚' : '▶';
  playWave.setAttribute('aria-label', label);
  playWave.disabled = Boolean(waveQueue && toggle.disabled);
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

function adjacentTrack(direction) {
  return waveQueue ? waveQueue[waveIndex + direction]?.href : adjacentSaved(direction);
}

function moveWaveForward(message) {
  if (waveIndex + 1 < waveQueue.length) {
    openTrack(waveQueue[++waveIndex], true, true);
  } else {
    waveQueue = null;
    waveStatus.textContent = message;
    updateTransport();
    updateWaveButton();
  }
}

function updateTransport() {
  stop.disabled = toggle.disabled;
  const previousHref = adjacentTrack(-1);
  const nextHref = adjacentTrack(1);
  previous.disabled = toggle.disabled || !(soundIndex > 0 || (previousHref && previousHref !== active?.href));
  next.disabled = toggle.disabled || !(soundIndex + 1 < soundCount || (nextHref && nextHref !== active?.href));
}

function moveTrack(direction) {
  const targetIndex = soundIndex + direction;
  if (targetIndex >= 0 && targetIndex < soundCount) {
    widgetController.skip(targetIndex);
    return;
  }
  if (waveQueue) {
    const target = waveQueue[waveIndex + direction];
    if (target) {
      waveIndex += direction;
      openTrack(target, true, true);
    }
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
  let previousPosition;
  let listenedMs = 0;
  let recorded = false;
  let failed = false;
  function updateSound() {
    controller.getCurrentSoundIndex((index) => {
      if (widgetController !== controller || index === currentSoundIndex) return;
      currentSoundIndex = index;
      previousPosition = undefined;
      listenedMs = 0;
      recorded = false;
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
    updateWaveButton();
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
  bind(events.PAUSE, () => {
    previousPosition = undefined;
    setPlaying(false);
  });
  bind(events.FINISH, () => {
    setPlaying(false);
    // The widget may advance within a playlist before getSounds returns.
    const finishedIndex = currentSoundIndex;
    controller.getSounds((sounds) => {
      if (widgetController !== controller || !Array.isArray(sounds)) return;
      if (sounds.length === 1 || (sounds.length > 1 && finishedIndex === sounds.length - 1)) {
        if (waveQueue) {
          moveWaveForward('Mix finished. Press play to start another.');
          return;
        }
        const href = adjacentSaved(1);
        if (href) openTrack(new URL(href), true);
      }
    });
  });
  bind(events.PLAY_PROGRESS, (event) => {
    updateProgress(event);
    if (recorded || currentSoundIndex === undefined || !Number.isFinite(event.currentPosition)) return;
    const position = event.currentPosition;
    const delta = position - previousPosition;
    previousPosition = position;
    if (delta > 0 && delta <= 2000) listenedMs += delta;
    if (listenedMs < 10000 && !(listenedMs >= 1000 && event.relativePosition >= 0.9)) return;

    recorded = true;
    const index = currentSoundIndex;
    controller.getCurrentSound((sound) => {
      if (widgetController !== controller || currentSoundIndex !== index) return;
      recordListen(parseLink(sound?.permalink_url) || active);
    });
  });
  bind(events.SEEK, (event) => {
    previousPosition = undefined;
    updateProgress(event);
  });
  bind(events.ERROR, () => {
    failed = true;
    clearTimeout(connectTimer);
    setPlaying(false);
    toggle.disabled = true;
    if (waveQueue) {
      moveWaveForward('SoundCloud couldn’t play the remaining tracks. Try starting another mix.');
      return;
    }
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

function openTrack(url, autoplay = false, fromWave = false) {
  if (!fromWave) {
    ++waveRequest;
    waveQueue = null;
    waveStatus.textContent = '';
  } else {
    waveStatus.textContent = 'Playing your mix';
  }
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
      if (waveQueue) {
        moveWaveForward('The SoundCloud player couldn’t connect. Try starting another mix.');
        return;
      }
      status.textContent = 'The desktop controls couldn’t connect. Try reopening the link.';
    }
  }
  waitForWidget();
  renderLibrary(false);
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
