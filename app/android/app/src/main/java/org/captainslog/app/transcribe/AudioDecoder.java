package org.captainslog.app.transcribe;

import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.ShortBuffer;

/**
 * Any recording the app makes (webm/Opus or mp4/AAC) to 16 kHz mono floats, with the system's own codecs.
 * About 2 to 3 seconds for 40 seconds of Opus on the tablet (specs/006-whisper-spike/results.md Q5).
 */
final class AudioDecoder {
    private AudioDecoder() {}

    static float[] decode(String path) throws IOException {
        MediaExtractor extractor = new MediaExtractor();
        extractor.setDataSource(path);
        int track = -1;
        for (int i = 0; i < extractor.getTrackCount(); i++) {
            String mime = extractor.getTrackFormat(i).getString(MediaFormat.KEY_MIME);
            if (mime != null && mime.startsWith("audio/")) {
                track = i;
                break;
            }
        }
        if (track < 0) throw new IOException("no audio track");
        extractor.selectTrack(track);
        MediaFormat format = extractor.getTrackFormat(track);
        MediaCodec codec = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME));
        codec.configure(format, null, null, 0);
        codec.start();

        int rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE);
        int channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
        short[] samples = new short[1 << 20];
        int count = 0;
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        boolean inputDone = false;
        boolean outputDone = false;
        while (!outputDone) {
            if (!inputDone) {
                int i = codec.dequeueInputBuffer(10_000);
                if (i >= 0) {
                    ByteBuffer buf = codec.getInputBuffer(i);
                    int n = extractor.readSampleData(buf, 0);
                    if (n < 0) {
                        codec.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                        inputDone = true;
                    } else {
                        codec.queueInputBuffer(i, 0, n, extractor.getSampleTime(), 0);
                        extractor.advance();
                    }
                }
            }
            int o = codec.dequeueOutputBuffer(info, 10_000);
            if (o >= 0) {
                ByteBuffer out = codec.getOutputBuffer(o);
                out.order(ByteOrder.LITTLE_ENDIAN);
                out.position(info.offset);
                out.limit(info.offset + info.size);
                ShortBuffer shorts = out.asShortBuffer();
                int n = shorts.remaining();
                if (count + n > samples.length) {
                    short[] bigger = new short[Math.max(samples.length * 2, count + n)];
                    System.arraycopy(samples, 0, bigger, 0, count);
                    samples = bigger;
                }
                shorts.get(samples, count, n);
                count += n;
                codec.releaseOutputBuffer(o, false);
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outputDone = true;
            } else if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                rate = codec.getOutputFormat().getInteger(MediaFormat.KEY_SAMPLE_RATE);
                channels = codec.getOutputFormat().getInteger(MediaFormat.KEY_CHANNEL_COUNT);
            }
        }
        codec.stop();
        codec.release();
        extractor.release();
        return mono16k(samples, count, rate, channels);
    }

    /** Mono, then 16 kHz by averaging the source samples that fall in each output sample (a box filter). */
    static float[] mono16k(short[] samples, int count, int rate, int channels) {
        int frames = count / Math.max(1, channels);
        float[] mono = new float[frames];
        for (int f = 0; f < frames; f++) {
            float s = 0;
            for (int c = 0; c < channels; c++) s += samples[f * channels + c] / 32768f;
            mono[f] = s / channels;
        }
        if (rate == 16_000) return mono;
        double ratio = rate / 16_000.0;
        int outLength = (int) (frames / ratio);
        float[] out = new float[outLength];
        for (int j = 0; j < outLength; j++) {
            double a = j * ratio;
            double b = Math.min((j + 1) * ratio, frames);
            double sum = 0;
            double weight = 0;
            for (int i = (int) a; i < b; i++) {
                double lo = Math.max(a, i);
                double hi = Math.min(b, i + 1);
                double w = hi - lo;
                if (w > 0) {
                    sum += mono[i] * w;
                    weight += w;
                }
            }
            out[j] = weight > 0 ? (float) (sum / weight) : 0f;
        }
        return out;
    }
}
