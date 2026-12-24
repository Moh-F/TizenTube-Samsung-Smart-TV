package com.liskovsoft.smartyoutubetv2.common.smarttizen;

import android.content.Context;
import android.content.SharedPreferences;

import com.liskovsoft.mediaserviceinterfaces.data.ChapterItem;
import com.liskovsoft.mediaserviceinterfaces.data.MediaItemMetadata;
import com.liskovsoft.mediaserviceinterfaces.data.SponsorSegment;
import com.liskovsoft.smartyoutubetv2.common.R;
import com.liskovsoft.smartyoutubetv2.common.app.models.data.Video;
import com.liskovsoft.smartyoutubetv2.common.app.models.playback.BasePlayerController;
import com.liskovsoft.smartyoutubetv2.common.app.models.playback.controllers.SponsorBlockController;
import com.liskovsoft.smartyoutubetv2.common.app.models.playback.ui.OptionItem;
import com.liskovsoft.smartyoutubetv2.common.app.models.playback.ui.UiOptionItem;
import com.liskovsoft.smartyoutubetv2.common.app.presenters.AppDialogPresenter;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * The "skip intro" player button. A click jumps to the end of the intro (SponsorBlock or a chapter named like
 * an intro), or forward by a chosen length when no intro is known. A long click opens the length list and, when
 * SponsorBlock knows one, a jump to the video's highlight.
 */
public class SkipIntroController extends BasePlayerController {
    // Own file: the upstream preference strings are positional, so a field added there breaks on their next change.
    private static final String PREFS = "smarttizen";
    private static final String PREF_LENGTH = "skip_intro_sec";
    private static final int[] LENGTHS_SEC = {30, 45, 60, 75, 85, 90, 105, 120, 150, 180};
    private List<ChapterItem> mChapters = Collections.emptyList();

    @Override
    public void onNewVideo(Video item) {
        mChapters = Collections.emptyList();
    }

    @Override
    public void onMetadata(MediaItemMetadata metadata) {
        List<ChapterItem> chapters = metadata != null ? metadata.getChapters() : null;
        mChapters = chapters != null ? chapters : Collections.<ChapterItem>emptyList();
    }

    @Override
    public void onButtonClicked(int buttonId, int buttonState) {
        Video video = getVideo();

        if (buttonId != R.id.action_skip_intro || getPlayer() == null || video == null || video.isLive) {
            return;
        }

        long durationMs = getPlayer().getDurationMs();
        getPlayer().setPositionMs(SkipIntro.target(getPlayer().getPositionMs(), durationMs, getLengthSec(), getIntros(durationMs)));
    }

    @Override
    public void onButtonLongClicked(int buttonId, int buttonState) {
        if (buttonId != R.id.action_skip_intro || getPlayer() == null) {
            return;
        }

        AppDialogPresenter dialog = getAppDialogPresenter();
        SponsorSegment highlight = findSegment(SponsorSegment.CATEGORY_POI_HIGHLIGHT);

        if (highlight != null) {
            dialog.appendSingleButton(UiOptionItem.from(getContext().getString(R.string.smarttizen_jump_highlight), option -> {
                dialog.closeDialog();
                if (getPlayer() != null) {
                    getPlayer().setPositionMs(highlight.getStartMs());
                }
            }));
        }

        List<OptionItem> options = new ArrayList<>();

        for (int seconds : LENGTHS_SEC) {
            options.add(UiOptionItem.from(getContext().getString(R.string.seek_interval_sec, String.valueOf(seconds)),
                    option -> getPrefs().edit().putInt(PREF_LENGTH, seconds).apply(),
                    seconds == getLengthSec()));
        }

        dialog.appendRadioCategory(getContext().getString(R.string.smarttizen_skip_intro_length), options);
        dialog.showDialog(getContext().getString(R.string.smarttizen_skip_intro));
    }

    private List<SkipIntro.Range> getIntros(long durationMs) {
        List<SkipIntro.Range> result = new ArrayList<>();

        for (SponsorSegment segment : getSegments()) {
            if (SponsorSegment.CATEGORY_INTRO.equals(segment.getCategory())) {
                result.add(new SkipIntro.Range(segment.getStartMs(), segment.getEndMs()));
            }
        }

        for (int i = 0; i < mChapters.size(); i++) {
            if (SkipIntro.isIntroTitle(mChapters.get(i).getTitle())) {
                long endMs = i + 1 < mChapters.size() ? mChapters.get(i + 1).getStartTimeMs() : durationMs;
                SkipIntro.Range range = new SkipIntro.Range(mChapters.get(i).getStartTimeMs(), endMs);

                if (SkipIntro.isChapterIntro(range)) {
                    result.add(range);
                }
            }
        }

        return result;
    }

    private SponsorSegment findSegment(String category) {
        for (SponsorSegment segment : getSegments()) {
            if (category.equals(segment.getCategory())) {
                return segment;
            }
        }

        return null;
    }

    private List<SponsorSegment> getSegments() {
        SponsorBlockController controller = getController(SponsorBlockController.class);
        List<SponsorSegment> segments = controller != null ? controller.getSegments() : null;
        return segments != null ? segments : Collections.<SponsorSegment>emptyList();
    }

    private int getLengthSec() {
        return getPrefs().getInt(PREF_LENGTH, SkipIntro.DEFAULT_LENGTH_SEC);
    }

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
