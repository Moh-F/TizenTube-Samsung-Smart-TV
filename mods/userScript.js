import initPatches from "./features/standaloneUserscript.js";
if (window.location.hostname === 'localhost') {
    initPatches();
}
import "./features/userAgentSpoofing.js";
import "whatwg-fetch";
import "core-js/proposals/object-getownpropertydescriptors";
// Tizen 3 (Chromium 47) lacks these; they are only added where the browser has none.
import "core-js/modules/es.object.values";
import "core-js/modules/es.object.entries";
import "core-js/modules/es.object.from-entries";
import "core-js/modules/es.string.pad-start";
import "core-js/modules/es.string.pad-end";
import "core-js/modules/es.array.includes";
import "core-js/modules/es.array.flat";
import "core-js/modules/es.array.flat-map";
import "core-js/modules/web.dom-collections.for-each";

import './translations/index.js'
import "./domrect-polyfill";
import "./features/adblock.js";
import "./features/sponsorblock.js";
import "./ui/ui.js";
import "./ui/speedUI.js";
import "./ui/theme.js";
import "./ui/settings.js";
import "./ui/disableWhosWatching.js";
import "./features/moreSubtitles.js";
import "./features/captionStylePersistence.js";
import "./features/updater.js";
import "./features/pictureInPicture.js";
import "./features/preferredVideoQuality.js";
import "./features/videoQueuing.js";
import "./features/enableFeatures.js";
import "./ui/customUI.js";
import "./ui/customGuideAction.js";
// After customGuideAction.js, so sorting and hiding menu entries never touches the exit entry.
import "./ui/exitButton.js";
import "./features/autoFrameRate.js";
import "./ui/clock.js";
import "./features/autoRetry.js";
import "./features/sleepTimer.js";
import "./features/skipIntro.js";
import "./features/smartPlayback.js";
import "./features/telemetry.js";
