package org.captainslog.app.transcribe;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.Random;
import org.junit.Test;

/**
 * The streaming resampler (spec 007 convergence, T045) must give what the whole-array version gave: the same box filter,
 * the same length, in a fraction of the memory. The reference below is that earlier whole-array version.
 */
public class MonoResamplerTest {
    /** The earlier version: everything in memory, mono first, then a box filter down to 16 kHz. */
    private static float[] reference(float[] mono, int rate) {
        if (rate == 16_000) return mono;
        double ratio = rate / 16_000.0;
        int frames = mono.length;
        int outLength = (int) (frames / ratio);
        float[] out = new float[outLength];
        for (int j = 0; j < outLength; j++) {
            double a = j * ratio;
            double b = Math.min((j + 1) * ratio, frames);
            double sum = 0;
            double weight = 0;
            for (int i = (int) a; i < b; i++) {
                double w = Math.min(b, i + 1) - Math.max(a, i);
                if (w > 0) {
                    sum += mono[i] * w;
                    weight += w;
                }
            }
            out[j] = weight > 0 ? (float) (sum / weight) : 0f;
        }
        return out;
    }

    private static float[] noise(int n, long seed) {
        Random r = new Random(seed);
        float[] x = new float[n];
        for (int i = 0; i < n; i++) x[i] = (r.nextFloat() - 0.5f) * 2f;
        return x;
    }

    private static float[] stream(float[] mono, int rate, int chunk) {
        MonoResampler r = new MonoResampler(rate);
        for (int i = 0; i < mono.length; i += chunk) {
            int n = Math.min(chunk, mono.length - i);
            for (int k = 0; k < n; k++) r.add(mono[i + k]);
        }
        return r.finish();
    }

    @Test
    public void givesTheSameSamplesAsTheWholeArrayVersionForTheRatesRecordersUse() {
        for (int rate : new int[] {48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 8_000}) {
            float[] in = noise(rate * 3 + 17, rate);
            float[] want = reference(in, rate);
            float[] got = stream(in, rate, 4096);
            assertEquals("length at " + rate, want.length, got.length);
            for (int i = 0; i < want.length; i++) assertEquals("sample " + i + " at " + rate, want[i], got[i], 1e-4f);
        }
    }

    @Test
    public void doesNotDependOnHowTheSamplesAreCutIntoChunks() {
        float[] in = noise(48_000 * 2, 7);
        float[] a = stream(in, 48_000, 1);
        float[] b = stream(in, 48_000, 960);
        float[] c = stream(in, 48_000, 100_000);
        assertEquals(a.length, b.length);
        assertEquals(a.length, c.length);
        for (int i = 0; i < a.length; i++) {
            assertEquals(a[i], b[i], 0f);
            assertEquals(a[i], c[i], 0f);
        }
    }

    @Test
    public void keepsSilenceSilentAndALevelALevel() {
        float[] level = new float[48_000];
        java.util.Arrays.fill(level, 0.25f);
        for (float v : stream(level, 48_000, 4096)) assertEquals(0.25f, v, 1e-6f);
        for (float v : stream(new float[48_000], 48_000, 4096)) assertEquals(0f, v, 0f);
    }

    @Test
    public void givesNothingForNothingAndGrowsForALongRecording() {
        assertEquals(0, stream(new float[0], 48_000, 10).length);
        float[] ten = stream(noise(48_000 * 600, 1), 48_000, 48_000); // ten minutes
        assertEquals(16_000 * 600, ten.length);
        assertTrue(ten.length > 0);
    }
}
