#!/usr/bin/env python3
"""Turn a clean SmartTube checkout into SmartTizen.

  python3 android/apply.py <SmartTube folder>

Copies android/overlay/ over the checkout and makes the small edits below. Every edit must match exactly
once: when SmartTube changes one of these places the script stops instead of building a half-changed app.
"""
import pathlib
import shutil
import sys

HERE = pathlib.Path(__file__).resolve().parent
JAVA = 'common/src/main/java/com/liskovsoft/smartyoutubetv2/common/'
TV = 'smarttubetv/src/main/java/com/liskovsoft/smartyoutubetv2/tv/'


def edits(version):
    glue = TV + 'ui/playback/other/VideoPlayerGlue.java'
    sponsor = JAVA + 'app/models/playback/controllers/SponsorBlockController.java'
    presenter = JAVA + 'app/presenters/PlaybackPresenter.java'
    tweaks = JAVA + 'prefs/PlayerTweaksData.java'
    settings = JAVA + 'app/presenters/settings/PlayerSettingsPresenter.java'
    return [
        # Identity
        ('smarttubetv/build.gradle', 'applicationId "app.smarttube.fdroid"', 'applicationId "com.mohdev.smarttizen"'),
        ('smarttubetv/build.gradle', 'versionCode 2492', 'versionCode ' + version['VERSION_CODE']),
        ('smarttubetv/build.gradle', 'versionName "33.02"', 'versionName "%s"' % version['VERSION_NAME']),
        ('smarttubetv/build.gradle', 'def project = "SmartTube"', 'def project = "SmartTizen"'),
        # Backups of SmartTube can be restored in SmartTizen and the other way round.
        (JAVA + 'utils/Utils.java', '"app.smarttube.fdroid",', '"app.smarttube.fdroid",\n            "com.mohdev.smarttizen",'),
        # The bridge apps open SmartTube, not this app.
        (JAVA + 'app/presenters/settings/AboutSettingsPresenter.java', '        appendInstallBridge(settingsPresenter);\n', ''),
        (JAVA + 'app/presenters/settings/AboutSimpleSettingsPresenter.java', '        appendInstallBridge(settingsPresenter);\n', ''),
        # Skip intro button
        (tweaks, 'public static final int PLAYER_BUTTON_DEFAULT = ',
         'public static final int PLAYER_BUTTON_SKIP_INTRO = 1 << 30; // far from the upstream values\n'
         '    public static final int PLAYER_BUTTON_DEFAULT = PLAYER_BUTTON_SKIP_INTRO | '),
        (settings, '                {R.string.auto_frame_rate, PlayerTweaksData.PLAYER_BUTTON_AFR},',
         '                {R.string.smarttizen_skip_intro, PlayerTweaksData.PLAYER_BUTTON_SKIP_INTRO},\n'
         '                {R.string.auto_frame_rate, PlayerTweaksData.PLAYER_BUTTON_AFR},'),
        (presenter, 'mEventListeners.add(new SponsorBlockController());',
         'mEventListeners.add(new SponsorBlockController());\n'
         '        mEventListeners.add(new com.liskovsoft.smartyoutubetv2.common.smarttizen.SkipIntroController());'),
        (glue, 'putAction(new SoundOffAction(context));',
         'putAction(new SoundOffAction(context));\n'
         '        putAction(new com.liskovsoft.smartyoutubetv2.tv.ui.playback.actions.SkipIntroAction(context));'),
        (glue, '        if (mPlayerTweaksData.isPlayerButtonEnabled(PlayerTweaksData.PLAYER_BUTTON_REPEAT_MODE)) {',
         '        if (mPlayerTweaksData.isPlayerButtonEnabled(PlayerTweaksData.PLAYER_BUTTON_SKIP_INTRO)) {\n'
         '            adapter.add(mActions.get(R.id.action_skip_intro));\n'
         '        }\n'
         '        if (mPlayerTweaksData.isPlayerButtonEnabled(PlayerTweaksData.PLAYER_BUTTON_REPEAT_MODE)) {'),
        # A video without segments kept those of the video before it.
        (sponsor, '        mSkipExclude = false;\n        if (getPlayer() != null) {',
         '        mSkipExclude = false;\n        mActiveSegments = mOriginalSegments = null;\n        if (getPlayer() != null) {'),
        (sponsor, '    private boolean checkVideo(Video video) {',
         '    public List<SponsorSegment> getSegments() {\n        return mOriginalSegments;\n    }\n\n'
         '    private boolean checkVideo(Video video) {'),
    ]


def read_version():
    lines = (HERE / 'version.env').read_text().splitlines()
    return dict(line.split('=', 1) for line in lines if '=' in line and not line.startswith('#'))


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    root = pathlib.Path(sys.argv[1])
    planned = {}
    problems = []
    for name, old, new in edits(read_version()):
        text = planned.get(name) or (root / name).read_text(encoding='utf-8').replace('\r\n', '\n')
        if text.count(old) != 1:
            problems.append('%s: found %d times: %s' % (name, text.count(old), old.strip()))
            continue
        planned[name] = text.replace(old, new)
    if problems:
        sys.exit('SmartTube changed, update android/apply.py:\n' + '\n'.join(problems))
    for name, text in planned.items():
        (root / name).write_text(text, encoding='utf-8')
    shutil.copytree(HERE / 'overlay', root, dirs_exist_ok=True)
    print('SmartTizen applied: %d files edited' % len(planned))


if __name__ == '__main__':
    main()
