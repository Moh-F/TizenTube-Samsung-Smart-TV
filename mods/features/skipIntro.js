// Skip intro: a button for series and movies.
// - When the intro's position is known (SponsorBlock, or a chapter named like an intro), a button
//   appears over the video while the intro starts, and OK on the remote jumps to its end.
// - Most series have no such data, so the player controls also get a button that jumps forward by a
//   fixed length (skipIntroSeconds). It goes to the end of the intro when that is known.

import { configRead } from '../config.js';
import { t } from 'i18next';

const POLL_MS = 500;
// The button takes over the OK key, so it only stays for a while and not for the whole intro.
const VISIBLE_MS = 10000;
const MIN_INTRO_SECONDS = 5;
const MIN_LONG_VIDEO_SECONDS = 10 * 60;
const MAX_CHAPTER_INTRO_SECONDS = 5 * 60;
const OK_KEY = 13;

const INTRO_CHAPTER = /^\W*(intro|opening|opening credits|opening theme|title sequence|theme song|main titles?|vorspann|generique|générique)\b/i;
const INTRO_CHAPTER_AR = /^[\s\d.:\-–]*(ال)?(مقدمة|مقدمه|شارة|شاره|تتر)(\s|$)/;

let chapterIntros = { videoId: null, intros: [] };
let button = null;
let shown = null; // { key, end, until }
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

// Called for every parsed YouTube response: remembers chapters that are named like an intro.
export function collectIntroChapters(response) {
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

function seekTo(video, time) {
    video.currentTime = isFinite(video.duration) ? Math.min(time, video.duration - 1) : time;
}

// The button in the player controls.
export function skipIntro() {
    const video = document.querySelector('video');
    if (!video) return;
    const intro = introAt(currentVideoId(), video.currentTime);
    seekTo(video, intro ? intro.end : video.currentTime + Number(configRead('skipIntroSeconds')));
}

export function shouldOfferSkipIntro() {
    if (!configRead('enableSkipIntroButton')) return false;
    const video = document.querySelector('video');
    // The length is unknown while the video loads: offer the button then.
    if (!video || !video.duration) return true;
    if (!isFinite(video.duration)) return false; // live
    return video.duration >= MIN_LONG_VIDEO_SECONDS || knownIntros(currentVideoId()).length > 0;
}

export function controlsVisible() {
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

function update() {
    const videoId = currentVideoId();
    const video = videoId && document.querySelector('video');
    if (!video || video.paused || window.isPipPlaying || window.screenTurnedOffAt ||
        !configRead('enableSkipIntroButton') || controlsVisible()) return hide();

    const intro = introAt(videoId, video.currentTime);
    if (!intro) return hide();

    const key = videoId + ':' + intro.start;
    if (dismissed[key]) return hide();
    if (!shown || shown.key !== key) shown = { key, end: intro.end, until: Date.now() + VISIBLE_MS };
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
        if (shown) update();
        if (shown) {
            const video = document.querySelector('video');
            seekTo(video, shown.end);
            hide();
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
