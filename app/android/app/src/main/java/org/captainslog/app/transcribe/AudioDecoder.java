package org.captainslog.app.transcribe;

import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.ShortBuffer;

/**
 * Any recording the app makes (webm/Opus or mp4/AAC) to 16 kHz mono floats, with the system's own codecs, in a stream.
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
        // Streamed straight to 16 kHz mono: the recording is never held at its own rate (spec 007 convergence, T045).
        MonoResampler resampler = new MonoResampler(rate);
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
                int frames = shorts.remaining() / Math.max(1, channels);
                for (int f = 0; f < frames; f++) {
                    float sum = 0;
                    for (int c = 0; c < channels; c++) sum += shorts.get() / 32768f;
                    resampler.add(sum / channels);
                }
                codec.releaseOutputBuffer(o, false);
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outputDone = true;
            } else if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                // The decoder says what it really produces before its first output: follow it. No sample has gone through
                // the resampler yet, so a new one for the decoder's own rate loses nothing.
                MediaFormat produced = codec.getOutputFormat();
                channels = produced.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                int producedRate = produced.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                if (producedRate != rate) {
                    rate = producedRate;
                    resampler = new MonoResampler(rate);
                }
            }
        }
        codec.stop();
        codec.release();
        extractor.release();
        return resampler.finish();
    }
}
