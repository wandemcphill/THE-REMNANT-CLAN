package com.theremnantclan.app;

import static org.junit.Assert.*;

import org.junit.Test;

/**
 * Local unit test for the TRC Capacitor Android shell.
 *
 * @see <a href="http://d.android.com/tools/testing">Testing documentation</a>
 */
public class ExampleUnitTest {

    @Test
    public void addition_isCorrect() {
        assertEquals(4, 2 + 2);
    }

    @Test
    public void shellPackageConstant_isTrcAppId() {
        // Keep the constant in lockstep with capacitor.config.ts / build.gradle.
        final String expectedAppId = "com.theremnantclan.app";
        assertEquals(expectedAppId, ExampleUnitTest.class.getPackage().getName());
    }
}
