// Playback features known from SmartTube: a speed for each channel, what happens when a video ends,
// and the time at which the video will end.

import { configRead, configWrite } from '../config.js';
import { controlsVisible } from './skipIntro.js';
import { t } from 'i18next';

const POLL_MS = 500;

function currentChannel() {
    const player = document.querySelector('.html5-video-player');
    const data = player && player.getVideoData ? player.getVideoData() : null;
    return (data && data.author) || null;
}

function isWatching() {
    return location.hash.indexOf('/watch') !== -1;
}

export function currentSpeed() {
    if (configRead('enableSpeedPerChannel')) {
        const speed = configRead('channelSpeeds')[currentChannel()];
        if (speed) return speed;
    }
    return configRead('videoSpeed');
}

// Called with the speed that was picked in the speed menu.
export function rememberSpeed(speed) {
    const channel = currentChannel();
    if (!configRead('enableSpeedPerChannel') || !channel) return configWrite('videoSpeed', speed);

    const speeds = Object.assign({}, configRead('channelSpeeds'));
    // The normal speed needs no entry.
    if (speed === configRead('videoSpeed')) delete speeds[channel];
    else speeds[channel] = speed;
    configWrite('channelSpeeds', speeds);
}

let pausedAtEnd = false;

// YouTube starts the next video when this one ends, so this acts just before the end.
function onTimeUpdate(evt) {
    const video = evt.target;
    if (!video || video.tagName !== 'VIDEO' || !isWatching() || !isFinite(video.duration)) return;

    const action = configRead('videoEndAction');
    const left = video.duration - video.currentTime;
    // timeupdate comes about every 250 ms, and more of the video passes in that time at a higher speed.
    if (left > 0.6 * Math.max(1, video.playbackRate)) {
        pausedAtEnd = false;
        return;
    }
    if (action === 'loop') {
        video.currentTime = 0;
    } else if (action === 'pause' && !pausedAtEnd) {
        // Only once: pressing play afterwards goes on to the next video.
        pausedAtEnd = true;
        video.pause();
    }
}

// Media events do not bubble, but they can be captured. This also survives a new video element.
document.addEventListener('timeupdate', onTimeUpdate, true);

let label = null;

export function endingTime(now, secondsLeft, is12Hour) {
    const end = new Date(now + secondsLeft * 1000);
    const minutes = ('0' + end.getMinutes()).slice(-2);
    if (!is12Hour) return ('0' + end.getHours()).slice(-2) + ':' + minutes;
    return (end.getHours() % 12 || 12) + ':' + minutes + (end.getHours() >= 12 ? ' PM' : ' AM');
}

function updateLabel() {
    const video = isWatching() && document.querySelector('video');
    const show = video && configRead('enableEndingTime') && isFinite(video.duration) && video.duration > 0 &&
        !window.isPipPlaying && !window.screenTurnedOffAt && controlsVisible();
    if (!show) {
        if (label) label.style.setProperty('display', 'none', 'important');
        return;
    }
    if (!label) {
        label = document.createElement('div');
        label.className = 'tt-ending-time';
    }
    if (label.parentNode !== document.body) document.body.appendChild(label);
    const left = (video.duration - video.currentTime) / (video.playbackRate || 1);
    label.textContent = t('smart.endsAt', { time: endingTime(Date.now(), left, configRead('isClock12HourFormat')) });
    label.style.setProperty('display', 'block', 'important');
}

setInterval(updateLabel, POLL_MS);
