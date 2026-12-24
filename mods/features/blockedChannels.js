// Hides the videos of chosen channels in the lists (SmartTube's channel blacklist). A channel is blocked from
// the long press menu of one of its videos and unblocked in the settings.
// The lists only carry the channel's name, so the name is what is stored.

import { configRead, configWrite } from '../config.js';

function textOf(text) {
    if (!text) return '';
    return (text.simpleText || (text.runs || []).map(run => run.text).join('')).trim();
}

export function channelOf(item) {
    const tile = item?.tileRenderer;
    if (tile) {
        return textOf(tile.metadata?.tileMetadataRenderer?.lines?.[0]?.lineRenderer?.items?.[0]?.lineItemRenderer?.text);
    }
    return (item?.lockupViewModel?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel
        ?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content || '').trim();
}

export function isBlocked(item) {
    const blocked = configRead('blockedChannels');
    return blocked.length > 0 && blocked.includes(channelOf(item));
}

export function blockChannel(name) {
    const blocked = configRead('blockedChannels');
    if (name && !blocked.includes(name)) configWrite('blockedChannels', blocked.concat(name));
}
