// When the player fails to start a video ("An error occurred"), open the same video again once,
// at the same position. A video that fails again shows YouTube's error as before.

import { configRead } from '../config.js';
import { onPlayer } from '../utils/Player.js';
import resolveCommand from '../resolveCommand.js';
import { showToast } from '../ui/ytUI.js';
import { t } from 'i18next';

const RETRY_WINDOW_MS = 2 * 60 * 1000;
const retried = {};

function retry(player) {
    if (!configRead('enableAutoRetryOnError')) return;
    const videoData = player.getVideoData ? player.getVideoData() : null;
    const videoId = videoData && videoData.video_id;
    if (!videoId) return;

    const now = Date.now();
    if (retried[videoId] && now - retried[videoId] < RETRY_WINDOW_MS) return;
    retried[videoId] = now;

    const position = player.getCurrentTime ? Math.floor(player.getCurrentTime() || 0) : 0;
    showToast(t('autoRetry.title'), t('autoRetry.subtitle'));
    setTimeout(() => {
        resolveCommand({
            watchEndpoint: {
                videoId,
                startTimeSeconds: position
            }
        });
    }, 1500);
}

onPlayer((player) => {
    player.addEventListener('onError', () => retry(player));
    player.addEventListener('onStateChange', () => {
        const state = player.getPlayerStateObject ? player.getPlayerStateObject() : null;
        if (state && state.isError) retry(player);
    });
});
