// Sleep timer: pauses the video after the chosen number of minutes. It is one-shot, like a TV's own
// sleep timer: it switches itself off when it fires and when the app starts.

import { configRead, configWrite, configChangeEmitter } from '../config.js';
import { showToast } from '../ui/ytUI.js';
import { t } from 'i18next';

let timer = null;

function schedule(minutes) {
    clearTimeout(timer);
    timer = null;
    if (!minutes) return;

    timer = setTimeout(() => {
        timer = null;
        const video = document.querySelector('video');
        if (video && !video.paused) video.pause();
        configWrite('sleepTimerMinutes', 0);
        showToast(t('sleepTimer.firedTitle'), t('sleepTimer.firedSubtitle'));
    }, minutes * 60 * 1000);

    showToast(t('sleepTimer.title'), t('sleepTimer.setSubtitle', { count: minutes }));
}

if (configRead('sleepTimerMinutes')) configWrite('sleepTimerMinutes', 0);

configChangeEmitter.addEventListener('configChange', (ev) => {
    if (ev.detail && ev.detail.key === 'sleepTimerMinutes') schedule(ev.detail.value);
});
