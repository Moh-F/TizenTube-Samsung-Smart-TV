package com.liskovsoft.smartyoutubetv2.tv.ui.playback.actions;

import android.content.Context;

import androidx.core.content.ContextCompat;
import androidx.leanback.widget.Action;

import com.liskovsoft.smartyoutubetv2.tv.R;

/**
 * Jumps over the intro of a series or movie.
 */
public class SkipIntroAction extends Action {
    public SkipIntroAction(Context context) {
        super(R.id.action_skip_intro);

        setIcon(ContextCompat.getDrawable(context, R.drawable.action_skip_intro));
        setLabel1(context.getString(R.string.smarttizen_skip_intro));
    }
}
