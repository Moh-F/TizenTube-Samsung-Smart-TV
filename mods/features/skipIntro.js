// Skip intro: a button for series and movies.
// - When the intro's position is known (SponsorBlock, or a chapter named like an intro), a button
//   appears over the video while the intro starts, and OK on the remote jumps to its end.
// - Most series have no such data, so the player controls also get a button that jumps forward by a
//   fixed length (skipIntroSeconds). It goes to the end of the intro when that is known.
// - Using that button teaches the app where this channel's intro is: later episodes of the channel
//   get the button over the video at the same place.

import { configRead, configWrite } from '../config.js';
import { showToast } from '../ui/ytUI.js';
import { t } from 'i18next';

const POLL_MS = 500;
// The button takes over the OK key, so it only stays for a while and not for the whole intro.
const VISIBLE_MS = 10000;
const MIN_INTRO_SECONDS = 5;
const MIN_LONG_VIDEO_SECONDS = 10 * 60;
const MAX_CHAPTER_INTRO_SECONDS = 5 * 60;
const OK_KEY = 13;
// Episodes do not start their intro at exactly the same second.
const LEARNED_BEFORE_SECONDS = 5;
const LEARNED_AFTER_SECONDS = 15;
const MAX_LEARNED_START_SECONDS = 15 * 60;
const MAX_LEARNED_CHANNELS = 100;
// Pressing the button again this soon means that the intro is longer.
const REPEAT_MS = 20000;
// A channel whose button is ignored in this many videos in a row is forgotten.
const MAX_IGNORED = 3;

const INTRO_CHAPTER = /^\W*(intro|opening|opening credits|opening theme|title sequence|theme song|main titles?|vorspann|generique|générique)\b/i;
const INTRO_CHAPTER_AR = /^[\s\d.:\-–]*(ال)?(مقدمة|مقدمه|شارة|شاره|تتر)(\s|$)/;

let chapterIntros = { videoId: null, intros: [] };
const channels = {}; // videoId -> channelId
let press = null; // { videoId, channel, at, length, time }: the last learned or used skip
let button = null;
let shown = null; // { key, offer, until }
let lastReport = '';
const dismissed = {};
let swallowKeyUp = false;

function currentVideoId() {
    if (location.hash.indexOf('/watch') === -1) return null;
    const match = location.hash.match(/[?&]v=([^&]+)/);
    return match ? match[1] : null;
}

function isIntroTitle(title) {
    return INTRO_CHAPTER.test(title) || INTRO_CHAPTER_AR.test(title);
}

function textOf(text) {
    if (!text) return '';
    return text.simpleText || (text.runs || []).map(run => run.text).join('');
}

// Called for every parsed YouTube response: remembers the channel of each video and the chapters that
// are named like an intro.
export function collectIntroData(response) {
    const details = response?.videoDetails;
    if (details?.videoId && details.channelId) {
        const known = Object.keys(channels);
        if (known.length > 50) known.forEach(id => delete channels[id]);
        channels[details.videoId] = details.channelId;
    }

    const mutations = response?.frameworkUpdates?.entityBatchUpdate?.mutations;
    if (!Array.isArray(mutations)) return;
    for (const mutation of mutations) {
        const entity = mutation?.payload?.macroMarkersListEntity;
        const markers = entity?.markersList?.markers;
        if (!entity?.externalVideoId || !Array.isArray(markers)) continue;
        if (entity.markersList.markerType !== 'MARKER_TYPE_CHAPTERS') continue;

        chapterIntros = {
            videoId: entity.externalVideoId,
            intros: markers
                .filter(marker => isIntroTitle(textOf(marker.title)))
                .map(marker => {
                    const start = Number(marker.startMillis) / 1000;
                    return { start, end: start + Number(marker.durationMillis) / 1000 };
                })
                // A longer "Intro" chapter is an introduction with content, not a title sequence.
                .filter(intro => intro.end - intro.start <= MAX_CHAPTER_INTRO_SECONDS)
        };
    }
}

function knownIntros(videoId) {
    const sponsorblock = window.sponsorblock;
    let intros = [];
    if (sponsorblock && sponsorblock.videoID === videoId && sponsorblock.segments) {
        intros = sponsorblock.segments
            .filter(segment => segment.category === 'intro')
            .map(segment => ({ start: segment.segment[0], end: segment.segment[1] }));
    }
    if (!intros.length && chapterIntros.videoId === videoId) intros = chapterIntros.intros;
    return intros.filter(intro => intro.end - intro.start >= MIN_INTRO_SECONDS);
}

function introAt(videoId, time) {
    return knownIntros(videoId).find(intro => time >= intro.start && time < intro.end - 1);
}

// The channel's learned intro, when the video is near the place where it started before.
function learnedAt(videoId, time) {
    const channel = channels[videoId];
    const learned = channel && configRead('skipIntroLearned')[channel];
    if (!learned || knownIntros(videoId).length) return null;
    if (time < learned.at - LEARNED_BEFORE_SECONDS || time > learned.at + LEARNED_AFTER_SECONDS) return null;
    return { start: learned.at, length: learned.length, channel };
}

function saveLearned(channel, value) {
    const all = Object.assign({}, configRead('skipIntroLearned'));
    // Last in the list = used most recently.
    delete all[channel];
    if (value) all[channel] = value;
    const keys = Object.keys(all);
    if (keys.length > MAX_LEARNED_CHANNELS) delete all[keys[0]];
    configWrite('skipIntroLearned', all);
}

function learn(videoId, time, seconds) {
    const channel = channels[videoId];
    if (!channel) return;

    if (press && press.videoId === videoId) {
        // Later presses in the same video are ordinary jumps, not another intro.
        if (Date.now() - press.time > REPEAT_MS) return;
        press.length += seconds;
    } else {
        if (time > MAX_LEARNED_START_SECONDS) return;
        if (!configRead('skipIntroLearned')[channel]) {
            showToast(t('skipIntro.popup'), t('skipIntro.learned'));
        }
        press = { videoId, channel, at: Math.floor(time), length: seconds };
    }
    press.time = Date.now();
    saveLearned(channel, { at: press.at, length: press.length, ignored: 0 });
}

function ignored(channel) {
    const learned = configRead('skipIntroLearned')[channel];
    if (!learned) return;
    const count = (learned.ignored || 0) + 1;
    saveLearned(channel, count >= MAX_IGNORED ? null : { at: learned.at, length: learned.length, ignored: count });
}

function seekTo(video, time) {
    video.currentTime = isFinite(video.duration) ? Math.min(time, video.duration - 1) : time;
}

// The button over the video.
function acceptOffer(video, videoId, offer) {
    if (!offer.channel) return seekTo(video, offer.end);
    const time = video.currentTime;
    press = { videoId, channel: offer.channel, at: Math.floor(time), length: offer.length, time: Date.now() };
    saveLearned(offer.channel, { at: press.at, length: press.length, ignored: 0 });
    seekTo(video, time + offer.length);
}

// The button in the player controls.
export function skipIntro() {
    const video = document.querySelector('video');
    if (!video) return;
    const videoId = currentVideoId();
    const intro = introAt(videoId, video.currentTime);
    if (intro) return seekTo(video, intro.end);

    const seconds = Number(configRead('skipIntroSeconds'));
    learn(videoId, video.currentTime, seconds);
    seekTo(video, video.currentTime + seconds);
}

export function shouldOfferSkipIntro() {
    if (!configRead('enableSkipIntroButton')) return false;
    const video = document.querySelector('video');
    // The length is unknown while the video loads: offer the button then.
    if (!video || !video.duration) return true;
    if (!isFinite(video.duration)) return false; // live
    return video.duration >= MIN_LONG_VIDEO_SECONDS || knownIntros(currentVideoId()).length > 0;
}

function controlsVisible() {
    const progressBar = document.querySelector('ytlr-progress-bar');
    return !!progressBar && progressBar.getAttribute('hybridnavfocusable') !== 'false';
}

function hide() {
    shown = null;
    if (button) button.style.setProperty('display', 'none', 'important');
}

function show() {
    if (!button) {
        button = document.createElement('div');
        button.className = 'tt-skip-intro';
    }
    // YouTube can rebuild the page's content.
    if (button.parentNode !== document.body) document.body.appendChild(button);
    button.textContent = t('skipIntro.popup');
    button.style.setProperty('display', 'block', 'important');
}

// Shown on the service's status page, to see on a PC why the button does not appear.
function report(videoId) {
    if (location.hostname !== 'localhost') return;
    const sponsorblock = window.sponsorblock;
    const progressBar = document.querySelector('ytlr-progress-bar');
    const channel = channels[videoId];
    const state = JSON.stringify({
        enabled: !!configRead('enableSkipIntroButton'),
        sponsorBlock: sponsorblock && sponsorblock.videoID === videoId ? sponsorblock.loadState : 'off',
        knownIntros: knownIntros(videoId).map(intro => [Math.round(intro.start), Math.round(intro.end)]),
        channelKnown: !!channel,
        learned: (channel && configRead('skipIntroLearned')[channel]) || null,
        controls: progressBar ? String(progressBar.getAttribute('hybridnavfocusable')) : 'no progress bar',
        shown: !!shown
    });
    if (state === lastReport) return;
    lastReport = state;
    const xhr = new XMLHttpRequest();
    xhr.open('POST', 'http://' + location.host + '/tizentube/skipIntro', true);
    xhr.setRequestHeader('Content-Type', 'text/plain');
    xhr.send(state);
}

function update() {
    refresh();
    const videoId = currentVideoId();
    if (videoId) report(videoId);
}

function refresh() {
    const videoId = currentVideoId();
    const video = videoId && document.querySelector('video');
    if (!video || video.paused || window.isPipPlaying || window.screenTurnedOffAt ||
        !configRead('enableSkipIntroButton') || controlsVisible()) return hide();

    const offer = introAt(videoId, video.currentTime) || learnedAt(videoId, video.currentTime);
    if (!offer) {
        // The learned place went by without a press.
        if (shown && shown.offer.channel && !dismissed[shown.key]) {
            dismissed[shown.key] = true;
            ignored(shown.offer.channel);
        }
        return hide();
    }

    const key = videoId + ':' + offer.start;
    if (dismissed[key]) return hide();
    // A learned place is only a guess, so its button stays until the window has passed.
    const visibleMs = offer.channel ? Infinity : VISIBLE_MS;
    if (!shown || shown.key !== key) shown = { key, offer, until: Date.now() + visibleMs };
    if (Date.now() > shown.until) {
        dismissed[key] = true;
        return hide();
    }
    show();
}

function onKey(evt) {
    if (evt.keyCode !== OK_KEY) return;
    if (evt.type === 'keydown') {
        // The controls can have opened since the last poll. OK belongs to them then.
        if (shown) refresh();
        if (shown) {
            const video = document.querySelector('video');
            const offer = shown.offer;
            hide();
            acceptOffer(video, currentVideoId(), offer);
            swallowKeyUp = true;
        } else if (!evt.repeat) {
            swallowKeyUp = false;
        }
    }
    // YouTube must not see any part of this key press, or it would pause the video.
    if (swallowKeyUp) {
        evt.preventDefault();
        evt.stopImmediatePropagation();
        if (evt.type === 'keyup') swallowKeyUp = false;
    }
}

window.addEventListener('keydown', onKey, true);
window.addEventListener('keypress', onKey, true);
window.addEventListener('keyup', onKey, true);
// Opening a video again offers the button again.
window.addEventListener('hashchange', () => {
    Object.keys(dismissed).forEach(key => delete dismissed[key]);
    hide();
});
setInterval(update, POLL_MS);
