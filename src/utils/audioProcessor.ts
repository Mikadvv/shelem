export const VOICE_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: { ideal: true },
  noiseSuppression: { ideal: true },
  autoGainControl: { ideal: true },
  channelCount: { ideal: 1 },
  sampleRate: { ideal: 48000 },
};

interface AudioGuardController {
  rawTrack: MediaStreamTrack;
  processedTrack: MediaStreamTrack;
  ctx: AudioContext;
  setMuted: (muted: boolean) => void;
  setRemotePlaybackActive: (active: boolean) => void;
  dispose: () => void;
}

const trackGuardMap = new WeakMap<MediaStreamTrack, AudioGuardController>();
let speakerDuckUntil = 0;

export function notifySpeakerPlayback(durationMs = 350): void {
  speakerDuckUntil = Math.max(speakerDuckUntil, Date.now() + durationMs);
}

let cachedHeadsetStatus = false;
async function checkHeadsetConnected(): Promise<boolean> {
  try {
    if (!navigator.mediaDevices?.enumerateDevices) return false;
    const devices = await navigator.mediaDevices.enumerateDevices();
    const headsetRegex = /(headset|headphone|earbud|earphone|airpod|buds|hands-free|bluetooth|usb audio)/i;
    cachedHeadsetStatus = devices.some(
      (d) => (d.kind === 'audiooutput' || d.kind === 'audioinput') && headsetRegex.test(d.label || '')
    );
    return cachedHeadsetStatus;
  } catch {
    return false;
  }
}

/**
 * Wraps raw microphone audio tracks through a real-time Web Audio anti-echo pipeline:
 * 1) Hardware AEC/NS/AGC constraints at capture time
 * 2) Speech band-pass filtering (105Hz high-pass + 6.8kHz low-pass) to block speaker boom & feedback
 * 3) Dynamics compressor to prevent sudden speaker spikes
 * 4) Adaptive Noise Gate / Speech-Band VAD with hangover hold & speaker ducking when no headset is detected
 */
export function attachEchoSafeAudioToStream(rawStream: MediaStream): MediaStream {
  const rawAudioTracks = rawStream.getAudioTracks();
  if (rawAudioTracks.length === 0) return rawStream;

  const rawTrack = rawAudioTracks[0];
  if (trackGuardMap.has(rawTrack)) {
    return rawStream;
  }

  // Ensure hardware echo cancellation is also requested on live track
  void rawTrack.applyConstraints(VOICE_AUDIO_CONSTRAINTS).catch(() => {});
  void checkHeadsetConnected();

  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;

  if (!AudioCtx) {
    return rawStream;
  }

  try {
    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    void ctx.resume().catch(() => {});

    const sourceStream = new MediaStream([rawTrack]);
    const source = ctx.createMediaStreamSource(sourceStream);

    // Band-limit to clear human voice so low speaker thump & high acoustic feedback are attenuated
    const highPass = ctx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = 105;
    highPass.Q.value = 0.75;

    const presenceBoost = ctx.createBiquadFilter();
    presenceBoost.type = 'peaking';
    presenceBoost.frequency.value = 1850;
    presenceBoost.Q.value = 0.9;
    presenceBoost.gain.value = 2.4;

    const lowPass = ctx.createBiquadFilter();
    lowPass.type = 'lowpass';
    lowPass.frequency.value = 6800;
    lowPass.Q.value = 0.7;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -24;
    compressor.knee.value = 12;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.14;

    const gateGain = ctx.createGain();
    gateGain.gain.value = 0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.35;

    const dest = ctx.createMediaStreamDestination();

    source.connect(highPass);
    highPass.connect(presenceBoost);
    presenceBoost.connect(lowPass);
    lowPass.connect(analyser);
    lowPass.connect(compressor);
    compressor.connect(gateGain);
    gateGain.connect(dest);

    const processedTrack = dest.stream.getAudioTracks()[0];
    if (!processedTrack) {
      void ctx.close().catch(() => {});
      return rawStream;
    }

    const freqBins = new Uint8Array(analyser.frequencyBinCount);
    const sampleRate = ctx.sampleRate || 48000;
    const hzPerBin = sampleRate / analyser.fftSize;
    const speechMinBin = Math.max(1, Math.floor(260 / hzPerBin));
    const speechMaxBin = Math.min(freqBins.length - 1, Math.ceil(3400 / hzPerBin));

    let muted = !rawTrack.enabled;
    let remoteActive = false;
    let noiseFloor = 10;
    let holdUntil = 0;
    let disposed = false;

    const tickInterval = window.setInterval(() => {
      if (disposed || rawTrack.readyState !== 'live' || processedTrack.readyState !== 'live') {
        return;
      }

      if (muted) {
        gateGain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
        return;
      }

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      analyser.getByteFrequencyData(freqBins);

      let speechSum = 0;
      let speechPeak = 0;
      let count = 0;
      for (let i = speechMinBin; i <= speechMaxBin; i++) {
        const val = freqBins[i];
        speechSum += val;
        if (val > speechPeak) speechPeak = val;
        count++;
      }
      const speechAvg = count > 0 ? speechSum / count : 0;
      const energy = speechAvg * 0.65 + speechPeak * 0.35;

      // Adapt ambient baseline slowly upward when closed, fast downward when quieter
      const isCurrentlyOpen = Date.now() < holdUntil;
      if (!isCurrentlyOpen) {
        const rate = energy < noiseFloor ? 0.14 : 0.025;
        noiseFloor = Math.max(6, Math.min(68, noiseFloor + (energy - noiseFloor) * rate));
      }

      // Tighten speech threshold when remote audio or speaker sound effects are playing without headphones
      const now = Date.now();
      const speakerBusy = remoteActive || now < speakerDuckUntil;
      const duckMultiplier = speakerBusy && !cachedHeadsetStatus ? 1.55 : 1.0;
      const openThreshold = Math.max(16, noiseFloor * 1.55 * duckMultiplier + 6);
      const closeThreshold = openThreshold * 0.72;

      if (energy >= openThreshold || (isCurrentlyOpen && energy >= closeThreshold)) {
        holdUntil = now + 280;
        const targetGain = speakerBusy && !cachedHeadsetStatus ? 0.85 : 1.0;
        gateGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.015);
      } else if (now >= holdUntil) {
        gateGain.gain.setTargetAtTime(0, ctx.currentTime, 0.085);
      }
    }, 28);

    const dispose = () => {
      if (disposed) return;
      disposed = true;
      window.clearInterval(tickInterval);
      try {
        source.disconnect();
        highPass.disconnect();
        presenceBoost.disconnect();
        lowPass.disconnect();
        compressor.disconnect();
        gateGain.disconnect();
        analyser.disconnect();
      } catch {
        // Ignore disconnect errors during cleanup
      }
      if (rawTrack.readyState === 'live') rawTrack.stop();
      if (processedTrack.readyState === 'live') processedTrack.stop();
      void ctx.close().catch(() => {});
    };

    const controller: AudioGuardController = {
      rawTrack,
      processedTrack,
      ctx,
      setMuted: (nextMuted: boolean) => {
        muted = nextMuted;
        rawTrack.enabled = !nextMuted;
        processedTrack.enabled = !nextMuted;
        if (nextMuted) {
          gateGain.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
        } else if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
      },
      setRemotePlaybackActive: (active: boolean) => {
        remoteActive = active;
      },
      dispose,
    };

    trackGuardMap.set(processedTrack, controller);
    trackGuardMap.set(rawTrack, controller);

    rawTrack.addEventListener('ended', dispose, { once: true });

    const outStream = new MediaStream([...rawStream.getVideoTracks(), processedTrack]);
    return outStream;
  } catch {
    return rawStream;
  }
}

export function setStreamMicEnabled(stream: MediaStream | null, enabled: boolean): void {
  if (!stream) return;
  stream.getAudioTracks().forEach((tr) => {
    const ctrl = trackGuardMap.get(tr);
    if (ctrl) {
      ctrl.setMuted(!enabled);
    } else {
      tr.enabled = enabled;
    }
  });
}

export function setStreamRemotePlaybackActive(stream: MediaStream | null, active: boolean): void {
  if (!stream) return;
  stream.getAudioTracks().forEach((tr) => {
    trackGuardMap.get(tr)?.setRemotePlaybackActive(active);
  });
}

export function stopAudioTracksSafely(tracks: MediaStreamTrack[]): void {
  tracks.forEach((tr) => {
    const ctrl = trackGuardMap.get(tr);
    if (ctrl) {
      ctrl.dispose();
    } else if (tr.readyState === 'live') {
      tr.stop();
    }
  });
}

export function stopStreamSafely(stream: MediaStream | null): void {
  if (!stream) return;
  stream.getVideoTracks().forEach((tr) => {
    if (tr.readyState === 'live') tr.stop();
  });
  stopAudioTracksSafely(stream.getAudioTracks());
}
