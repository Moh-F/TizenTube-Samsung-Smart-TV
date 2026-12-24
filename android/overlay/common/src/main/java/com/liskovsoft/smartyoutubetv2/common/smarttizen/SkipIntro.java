package com.liskovsoft.smartyoutubetv2.common.smarttizen;

import java.util.List;
import java.util.regex.Pattern;

/**
 * Decides where the "skip intro" button jumps to. No Android classes here, so it runs in plain unit tests.
 * The rules match mods/features/skipIntro.js of the Tizen build.
 */
public final class SkipIntro {
    public static final int DEFAULT_LENGTH_SEC = 85;
    private static final long MIN_INTRO_MS = 5_000;
    /** A longer "Intro" chapter is an introduction with content, not a title sequence. */
    private static final long MAX_CHAPTER_INTRO_MS = 5 * 60_000;
    private static final Pattern INTRO_CHAPTER = Pattern.compile(
            "^\\W*(intro|opening|opening credits|opening theme|title sequence|theme song|main titles?|vorspann|generique|générique)\\b.*",
            Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
    private static final Pattern INTRO_CHAPTER_AR = Pattern.compile(
            "^[\\s\\d.:\\-–]*(ال)?(مقدمة|مقدمه|شارة|شاره|تتر)(\\s.*|$)", Pattern.DOTALL);

    private SkipIntro() {
    }

    public static final class Range {
        public final long startMs;
        public final long endMs;

        public Range(long startMs, long endMs) {
            this.startMs = startMs;
            this.endMs = endMs;
        }
    }

    public static boolean isIntroTitle(String title) {
        return title != null && (INTRO_CHAPTER.matcher(title).matches() || INTRO_CHAPTER_AR.matcher(title).matches());
    }

    public static boolean isChapterIntro(Range range) {
        return range.endMs - range.startMs <= MAX_CHAPTER_INTRO_MS;
    }

    /**
     * @return the end of the intro at this position, or the position moved forward by the chosen length
     */
    public static long target(long positionMs, long durationMs, int lengthSec, List<Range> intros) {
        long target = positionMs + lengthSec * 1_000L;

        for (Range intro : intros) {
            if (intro.endMs - intro.startMs >= MIN_INTRO_MS && positionMs >= intro.startMs && positionMs < intro.endMs - 1_000) {
                target = intro.endMs;
                break;
            }
        }

        // Stay inside the video. Never jump back near its end.
        return durationMs > 0 ? Math.max(positionMs, Math.min(target, durationMs - 1_000)) : target;
    }
}
