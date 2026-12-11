// TizenTube Cobalt Update Checker

import { buttonItem, showModal, showToast, overlayPanelItemListRenderer, scrollPaneRenderer, overlayMessageRenderer } from '../ui/ytUI.js';
import { configRead, configWrite } from '../config.js';
import { t } from 'i18next';

// If TizenTube is not running on Cobalt, do nothing
// Add a timeout since reloading the home page while the updater pop up is shown causes the pop up to instantly disappear.
setTimeout(() => {
    if (!configRead('enableUpdater')) return;
    const currentEpoch = Math.floor(Date.now() / 1000);
    if (configRead('dontCheckUpdateUntil') > currentEpoch) {
        console.info('Skipping update check until', new Date(configRead('dontCheckUpdateUntil') * 1000).toLocaleString());
        return;
    }
    if (window.h5vcc && window.h5vcc.tizentube) checkForUpdates();
    else if (window.location.hostname === 'localhost') checkForStandaloneUpdates();
}, 2500);

// The standalone app for older TVs (TizenTubeOld.wgt) cannot install updates itself, so it only says
// that a newer release of this repository exists; it is installed from the PC as before.
const STANDALONE_RELEASES_URL = 'https://api.github.com/repos/Moh-F/tizentube-samsung-smart-tv/releases/latest';

function compareVersions(a, b) {
    const pa = String(a).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
    const pb = String(b).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
    }
    return 0;
}

function checkForStandaloneUpdates() {
    fetch('http://' + window.location.host + '/tizentube/status')
        .then(r => r.json())
        .then(status => {
            if (!status.version || status.version.indexOf('__') === 0) return;
            return fetch(STANDALONE_RELEASES_URL)
                .then(r => {
                    if (!r.ok) throw new Error('No release');
                    return r.json();
                })
                .then(release => {
                    const latestVersion = release.tag_name.replace(/^v/, '');
                    if (compareVersions(latestVersion, status.version) > 0) {
                        showToast(
                            t('settings.options.updater.updateAvailable.title'),
                            t('settings.options.updater.standaloneUpdate', { latestVersion, currentVersion: status.version })
                        );
                        // Remind once a day at most.
                        configWrite('dontCheckUpdateUntil', Math.floor(Date.now() / 1000) + 86400);
                    }
                });
        })
        .catch(e => console.info('Standalone update check skipped:', e));
}

function getLatestRelease() {
    return fetch('https://api.github.com/repos/reisxd/TizenTubeCobalt/releases/latest')
        .then(response => {
            if (!response.ok) {
                throw new Error('Network response was not ok');
            }
            return response.json();
        });
}

function checkForUpdates(showNoUpdateToast) {
    const currentAppVersion = window.h5vcc.tizentube.GetVersion();
    const currentEpoch = Math.floor(Date.now() / 1000);

    getLatestRelease()
        .then(release => {
            const latestVersion = release.tag_name.replace('v', '');
            const releaseDate = new Date(release.published_at).getTime() / 1000;

            let architecture;
            let downloadUrl;

            if (window.h5vcc.tizentube.GetArchitecture) {
                architecture = window.h5vcc.tizentube.GetArchitecture();
            }

            if (architecture) {
                if (architecture === 'arm64-v8a') {
                    downloadUrl = release.assets.find(asset => asset.name.includes('arm64.apk')).browser_download_url;
                } else {
                    downloadUrl = release.assets.find(asset => asset.name.includes('arm.apk')).browser_download_url;
                }
            } else downloadUrl = release.assets[0].browser_download_url;

            if (latestVersion !== currentAppVersion) {
                console.info(`New version available: ${latestVersion} (current: ${currentAppVersion})`);
                const msg = `${t('settings.options.updater.releaseDate', { date: new Date(releaseDate * 1000).toLocaleString() })}\n${release.body}`.replace(/#/g, '').replace(/\*/g, '').trim();

                const buttons = [
                    buttonItem(
                        { title: t('settings.options.updater.updateNow.title'), subtitle: t('settings.options.updater.updateNow.subtitle') },
                        { icon: 'DOWN_ARROW' },
                        [
                            {
                                customAction: {
                                    action: 'UPDATE_DOWNLOAD',
                                    parameters: downloadUrl
                                }
                            },
                            {
                                signalAction: {
                                    signal: 'POPUP_BACK'
                                }
                            }
                        ]
                    ),
                    buttonItem(
                        { title: t('settings.options.updater.remindLater.title'), subtitle: t('settings.options.updater.remindLater.subtitle') },
                        { icon: 'SEARCH_HISTORY' },
                        [
                            {
                                customAction: {
                                    action: 'UPDATE_REMIND_LATER',
                                    parameters: currentEpoch + 86400
                                }
                            },
                            {
                                signalAction: {
                                    signal: 'POPUP_BACK'
                                }
                            }
                        ]
                    )
                ];

                // Add an empty message so the CSS doesn't get screwed after user input
                buttons.push(overlayMessageRenderer(' '));
                buttons.push(overlayMessageRenderer(msg));

                showModal(
                    {
                        title: t('settings.options.updater.updateAvailable.title'),
                        subtitle: t('settings.options.updater.updateAvailable.subtitle', { latestVersion, currentVersion: currentAppVersion })
                    },
                    overlayPanelItemListRenderer(buttons),
                    'tt-update-modal',
                    false
                )
            } else {
                console.info('You are using the latest version of TizenTube.');
                if (showNoUpdateToast) {
                    showToast(t('settings.options.updater.upToDate.title'), t('settings.options.updater.upToDate.subtitle', { version: currentAppVersion }), null);
                }
            }
        })
        .catch(error => {
            console.error('Error fetching the latest release:', error);
            showToast(t('settings.options.updater.checkFailed.title'), t('settings.options.updater.checkFailed.subtitle'), null);
        });
}

export default checkForUpdates;