import { GtcrnWorkletNode } from '@sapphi-red/web-noise-suppressor';
import modelUrl from '@sapphi-red/web-noise-suppressor/gtcrn.wasm?url';
import workletUrl from '@sapphi-red/web-noise-suppressor/gtcrnWorklet.js?url';
import type { AudioProcessorOptions, Track, TrackProcessor } from 'livekit-client';

export const noiseFilterName = 'noise-filter';

/** The filter runs in an audio worklet, which browsers offer only on secure pages. */
export const noiseFilterSupported =
  typeof AudioWorkletNode === 'function' && typeof WebAssembly === 'object';

let model: Promise<ArrayBuffer> | undefined;

/**
 * Fetches the model once for the page. It is compiled here first because a worklet that can't
 * start it doesn't fail: it sends silence, which would mute the microphone without a word.
 */
function loadModel() {
  model ??= (async () => {
    const response = await fetch(modelUrl);
    if (!response.ok) throw new Error(`The noise filter didn’t load (${response.status})`);
    const bytes = await response.arrayBuffer();
    await WebAssembly.compile(bytes);
    return bytes;
  })().catch((error: unknown) => {
    model = undefined;
    throw error;
  });
  return model;
}

/** A context that the browser won't let run yet would pass on silence, so it has to be running. */
async function start(context: AudioContext) {
  if (context.state !== 'running')
    await Promise.race([context.resume(), new Promise((resolve) => setTimeout(resolve, 1000))]);
  if (context.state !== 'running') throw new Error('The noise filter couldn’t start its audio');
}

/**
 * Takes typing, fans, traffic and other sounds that aren't a voice out of the microphone before
 * it is sent. It runs GTCRN, a small speech enhancement model, in an audio worklet, which adds
 * about 30 ms and a few percent of one core.
 *
 * It keeps an audio context of its own at 48 kHz, the rate the model's worklet accepts and the
 * rate calls are sent at, instead of the room's, which follows the speaker's rate.
 */
class NoiseFilter implements TrackProcessor<Track.Kind.Audio, AudioProcessorOptions> {
  readonly name = noiseFilterName;
  processedTrack?: MediaStreamTrack;
  #context: AudioContext | undefined;
  #filter: GtcrnWorkletNode | undefined;
  #input: { track: MediaStreamTrack; source: MediaStreamAudioSourceNode } | undefined;

  async init({ track }: AudioProcessorOptions) {
    const context = new AudioContext({ sampleRate: 48_000, latencyHint: 'interactive' });
    this.#context = context;
    try {
      const [wasmBinary] = await Promise.all([
        loadModel(),
        context.audioWorklet.addModule(workletUrl),
      ]);
      const filter = new GtcrnWorkletNode(context, { maxChannels: 1, wasmBinary });
      // The model hears one channel, so a stereo microphone is mixed down rather than cut to its left side.
      filter.channelCount = 1;
      filter.channelCountMode = 'explicit';
      const output = new MediaStreamAudioDestinationNode(context, { channelCount: 1 });
      filter.connect(output);
      this.#filter = filter;
      this.#listen(track);
      await start(context);
      // A destination's stream always holds exactly one track.
      this.processedTrack = output.stream.getAudioTracks()[0]!;
    } catch (error) {
      await this.destroy();
      throw error;
    }
  }

  /** LiveKit calls this with the new microphone after a device switch or a reconnect. */
  async restart({ track }: AudioProcessorOptions) {
    this.#listen(track);
  }

  async destroy() {
    const context = this.#context;
    this.#input?.source.disconnect();
    this.#filter?.destroy();
    this.#input = undefined;
    this.#filter = undefined;
    this.#context = undefined;
    await context?.close();
  }

  #listen(track: MediaStreamTrack) {
    if (!this.#context || !this.#filter || this.#input?.track === track) return;
    this.#input?.source.disconnect();
    const source = this.#context.createMediaStreamSource(new MediaStream([track]));
    source.connect(this.#filter);
    this.#input = { track, source };
  }
}

export const createNoiseFilter = () => new NoiseFilter();
