package com.liskovsoft.smartyoutubetv2.common.smarttizen;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import com.liskovsoft.smartyoutubetv2.common.smarttizen.SkipIntro.Range;

import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

public class SkipIntroTest {
    private static final List<Range> INTRO = Collections.singletonList(new Range(30_000, 120_000));

    @Test
    public void jumpsToTheEndOfAKnownIntro() {
        assertEquals(120_000, SkipIntro.target(40_000, 1_800_000, 85, INTRO));
    }

    @Test
    public void jumpsByTheChosenLengthOutsideAnIntro() {
        assertEquals(95_000, SkipIntro.target(10_000, 1_800_000, 85, INTRO));
        assertEquals(290_000, SkipIntro.target(200_000, 1_800_000, 90, INTRO));
    }

    @Test
    public void ignoresTinyIntros() {
        assertEquals(61_000, SkipIntro.target(1_000, 1_800_000, 60, Arrays.asList(new Range(0, 4_000))));
    }

    @Test
    public void staysInsideTheVideoAndNeverGoesBack() {
        assertEquals(99_000, SkipIntro.target(50_000, 100_000, 85, Collections.<Range>emptyList()));
        assertEquals(99_500, SkipIntro.target(99_500, 100_000, 85, Collections.<Range>emptyList()));
    }

    @Test
    public void recognisesIntroChapters() {
        for (String title : new String[] {"Intro", "0:00 - Opening credits", "Vorspann", "Générique", "المقدمة", "شارة البداية", "1. تتر"}) {
            boolean expected = !title.startsWith("0:00"); // digits are word characters, as in the Tizen build
            assertEquals(title, expected, SkipIntro.isIntroTitle(title));
        }
        assertFalse(SkipIntro.isIntroTitle("Introducing the team"));
        assertFalse(SkipIntro.isIntroTitle(null));
    }

    @Test
    public void longIntroChaptersAreContent() {
        assertTrue(SkipIntro.isChapterIntro(new Range(0, 90_000)));
        assertFalse(SkipIntro.isChapterIntro(new Range(0, 600_000)));
    }
}
