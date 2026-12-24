const CONFIG_KEY = 'ytaf-configuration';
const defaultConfig = {
  enableAdBlock: true,
  enableSponsorBlock: true,
  enableSponsorBlockToasts: true,
  sponsorBlockManualSkips: ['intro', 'outro', 'filler'],
  enableSponsorBlockSponsor: true,
  enableSponsorBlockIntro: true,
  enableSponsorBlockOutro: true,
  enableSponsorBlockInteraction: true,
  enableSponsorBlockSelfPromo: true,
  enableSponsorBlockPreview: true,
  enableSponsorBlockMusicOfftopic: true,
  enableSponsorBlockFiller: false,
  enableSponsorBlockHighlight: true,
  videoSpeed: 1,
  preferredVideoQuality: 'auto',
  enableDeArrow: true,
  enableDeArrowThumbnails: false,
  focusContainerColor: '#0f0f0f',
  routeColor: '#0f0f0f',
  enableFixedUI: (window.h5vcc) ? false : true,
  enableHqThumbnails: false,
  enableChapters: true,
  enableLongPress: true,
  enableShorts: true,
  dontCheckUpdateUntil: 0,
  enableWhoIsWatchingMenu: false,
  permanentlyEnableWhoIsWatchingMenu: false,
  enableWhosWatchingMenuOnAppExit: false,
  enableShowUserLanguage: true,
  enableShowOtherLanguages: false,
  enableCaptionStylePersistence: true,
  captionStyleSettings: null,
  captionRawKeyBackups: {},
  showWelcomeToast: true,
  enablePreviousNextButtons: true,
  enableSuperThanksButton: false,
  enableAIAskButton: false,
  enableSpeedControlsButton: true,
  enablePatchingVideoPlayer: true,
  enableMPButton: true,
  enableSwapMPWithPIP: false,
  enablePreviews: true,
  enableHideWatchedVideos: false,
  hideWatchedVideosThreshold: 80,
  hideWatchedVideosPages: [],
  enableHideEndScreenCards: false,
  enableYouThereRenderer: true,
  lastAnnouncementCheck: 0,
  enableScreenDimming: false,
  dimmingTimeout: 60,
  dimmingOpacity: 0.5,
  enablePaidPromotionOverlay: true,
  speedSettingsIncrement: 0.25,
  videoPreferredCodec: 'any',
  launchToOnStartup: null,
  reloadHomeOnStartup: true,
  disabledSidebarContents: [],
  sidebarContentsOrder: [],
  disableChannelsOnSidebar: false,
  enableUpdater: true,
  autoFrameRate: false,
  autoFrameRatePauseVideoFor: 0,
  enableSigninReminder: false,
  sortSubscriptionsByAlphabet: false,
  enableClock: false,
  isClock12HourFormat: false,
  clockShowSeconds: false,
  clockHideWhenVideoPlaying: false,
  disableEnlargingThumbnails: false,
  enableShrinkingThumbnails: false,
  hideRelatedVideosPlayer: false,
  enableAutoRetryOnError: true,
  sleepTimerMinutes: 0,
  enableSkipIntroButton: true,
  skipIntroSeconds: 85,
  enableSettingsBackup: true,
  enableStatistics: true,
  enableSpeedPerChannel: false,
  channelSpeeds: {},
  videoEndAction: 'next',
  enableEndingTime: true,
  blockedChannels: [],
};

let localConfig;

// In proxy mode (page served by the TizenTube service) the settings are also backed up to the
// service, because localStorage belongs to one origin and is lost when the app opens on another one.
const canBackup = window.location.hostname === 'localhost';
const BACKUP_URL = 'http://' + window.location.host + '/tizentube/config';

function readBackup() {
  try {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', BACKUP_URL, false);
    xhr.send();
    if (xhr.status === 200) return JSON.parse(xhr.responseText);
  } catch (err) {
    console.warn('Config backup read failed:', err);
  }
  return null;
}

let backupTimeout = null;
function scheduleBackup() {
  if (!canBackup || localConfig.enableSettingsBackup === false) return;
  clearTimeout(backupTimeout);
  backupTimeout = setTimeout(() => {
    try {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', BACKUP_URL, true);
      xhr.setRequestHeader('Content-Type', 'text/plain');
      xhr.send(JSON.stringify(localConfig));
    } catch (err) {
      console.warn('Config backup failed:', err);
    }
  }, 2000);
}

try {
  localConfig = JSON.parse(window.localStorage[CONFIG_KEY]);
  if (!localConfig || typeof localConfig !== 'object') throw new Error('Empty config');
  scheduleBackup();
} catch (err) {
  console.warn('Config read failed:', err);
  const backup = canBackup ? readBackup() : null;
  if (backup && typeof backup === 'object') {
    console.info('Restored TizenTube settings from the service backup.');
    localConfig = backup;
    try {
      window.localStorage[CONFIG_KEY] = JSON.stringify(localConfig);
    } catch (_) {}
  } else {
    localConfig = defaultConfig;
  }
}

export function configRead(key) {
  if (localConfig[key] === undefined) {
    console.warn('Populating key', key, 'with default value', defaultConfig[key]);
    localConfig[key] = defaultConfig[key];
  }

  return localConfig[key];
}

export function configWrite(key, value) {
  console.info('Setting key', key, 'to', value);
  localConfig[key] = value;
  window.localStorage[CONFIG_KEY] = JSON.stringify(localConfig);
  scheduleBackup();
  configChangeEmitter.dispatchEvent(new CustomEvent('configChange', { detail: { key, value } }));
}

export const configChangeEmitter = {
  listeners: {},
  addEventListener(type, callback) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(callback);
  },
  removeEventListener(type, callback) {
    if (!this.listeners[type]) return;
    this.listeners[type] = this.listeners[type].filter(cb => cb !== callback);
  },
  dispatchEvent(event) {
    const type = event.type;
    if (!this.listeners[type]) return;
    this.listeners[type].forEach(cb => {
      try {
        cb.call(this, event)
      } catch (_) {};
    });
  }
};
