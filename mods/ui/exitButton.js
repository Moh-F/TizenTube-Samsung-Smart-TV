// Adds an "Exit app" entry at the end of the left menu.

import { t } from 'i18next';
import { GuideEntryRenderer } from './ytUI.js';

const ACTION = 'EXIT_APP';

function isExitEntry(item) {
    return item?.guideEntryRenderer?.navigationEndpoint?.signalAction?.customAction?.action === ACTION;
}

function addExitEntry(response) {
    if (!response || !Array.isArray(response.items)) return;
    const sections = response.items.filter(item => Array.isArray(item?.guideSectionRenderer?.items));
    if (!sections.length) return;
    // The page may parse a guide again that it stored with the entry already in it.
    if (sections.some(section => section.guideSectionRenderer.items.some(isExitEntry))) return;

    sections[sections.length - 1].guideSectionRenderer.items.push(GuideEntryRenderer(
        t('exitApp.title'),
        { signalAction: { customAction: { action: ACTION, parameters: [] } } },
        'OPEN_IN_NEW'
    ));
}

// Cobalt has its own way out; this is for the TV's web browser engine.
if (!window.h5vcc) {
    const origParse = JSON.parse;
    JSON.parse = function () {
        const r = origParse.apply(this, arguments);
        try {
            addExitEntry(r);
        } catch (e) {
            console.error('Failed to add the exit entry:', e);
        }
        return r;
    };
}
