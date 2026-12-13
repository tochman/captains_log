package org.captainslog.app.transcribe;

import java.util.Arrays;

/**
 * Mono samples at any rate down to 16 kHz, one sample at a time, with a box filter: each output sample is the average of
 * the input samples that fall in its slot, weighted by how much of each falls in it. Streaming, so a long recording is
 * never held at its original rate (about 30 MB per ten minutes at 16 kHz instead of five times that and more);
 * it gives the same samples as doing the whole array at once (MonoResamplerTest).
 */
final class MonoResampler {
    private final double ratio;
    private double boundary;
    private double sum;
    private double weight;
    private long index;
    private float[] out = new float[1 << 16];
    private int count;

    MonoResampler(int sampleRate) {
        ratio = sampleRate / 16_000.0;
        boundary = ratio;
    }

    void add(float sample) {
        double start = index;
        double end = index + 1;
        while (start < end) {
            double segmentEnd = Math.min(end, boundary);
            double w = segmentEnd - start;
            sum += sample * w;
            weight += w;
            start = segmentEnd;
            if (segmentEnd >= boundary - 1e-9) {
                emit(weight > 0 ? (float) (sum / weight) : 0f);
                sum = 0;
                weight = 0;
                boundary += ratio;
            }
        }
        index++;
    }

    private void emit(float value) {
        if (count == out.length) out = Arrays.copyOf(out, out.length * 2);
        out[count++] = value;
    }

    /** What has been resampled so far; a last, partly filled slot is left out, as it always was. */
    float[] finish() {
        return Arrays.copyOf(out, count);
    }
}
