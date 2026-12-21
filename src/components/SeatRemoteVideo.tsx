import React, { useEffect, useRef, useState } from 'react';

interface SeatRemoteVideoProps {
  stream?: MediaStream | null;
  camOn?: boolean;
  fallbackAvatarUrl?: string;
  fallbackAlt?: string;
  muted?: boolean;
  className?: string;
}

/**
 * Renders a remote player's live WebRTC video + audio track cleanly inside
 * any circular or rounded-square container. Audio continues playing even when
 * the remote peer toggles their camera off (cleanly falling back to their avatar).
 */
export function SeatRemoteVideo({
  stream,
  camOn = true,
  fallbackAvatarUrl,
  fallbackAlt = '',
  muted = false,
  className,
}: SeatRemoteVideoProps) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [hasFrames, setHasFrames] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || !stream) {
      setHasFrames(false);
      return;
    }
    if (el.srcObject !== stream) el.srcObject = stream;
    el.muted = muted;
    el.playsInline = true;
    void el.play().catch(() => {
      // Autoplay with sound may wait for first user tap on strict mobile WebViews
    });

    const evaluateVideo = () => {
      const vidTracks = stream.getVideoTracks();
      const liveTrack = vidTracks.some(
        (t) => t.readyState === 'live' && t.enabled && !t.muted
      );
      setHasFrames(Boolean(camOn && liveTrack && el.videoWidth > 0));
    };

    evaluateVideo();
    const vidTracks = stream.getVideoTracks();
    for (const t of vidTracks) {
      t.addEventListener('mute', evaluateVideo);
      t.addEventListener('unmute', evaluateVideo);
      t.addEventListener('ended', evaluateVideo);
    }
    el.addEventListener('loadeddata', evaluateVideo);
    el.addEventListener('playing', evaluateVideo);
    el.addEventListener('resize', evaluateVideo);
    const poll = window.setInterval(evaluateVideo, 700);

    return () => {
      window.clearInterval(poll);
      for (const t of vidTracks) {
        t.removeEventListener('mute', evaluateVideo);
        t.removeEventListener('unmute', evaluateVideo);
        t.removeEventListener('ended', evaluateVideo);
      }
      el.removeEventListener('loadeddata', evaluateVideo);
      el.removeEventListener('playing', evaluateVideo);
      el.removeEventListener('resize', evaluateVideo);
    };
  }, [stream, camOn, muted]);

  const showVideo = Boolean(stream && camOn && hasFrames);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        borderRadius: 'inherit',
        background: '#0d2b22',
      }}
    >
      {fallbackAvatarUrl ? (
        <img
          src={fallbackAvatarUrl}
          alt={fallbackAlt}
          referrerPolicy="no-referrer"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: '50% 35%',
            display: 'block',
          }}
        />
      ) : null}
      {stream ? (
        <video
          ref={ref}
          autoPlay
          playsInline
          muted={muted}
          className={className}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: '50% 50%',
            display: 'block',
            opacity: showVideo ? 1 : 0,
            pointerEvents: 'none',
            transition: 'opacity 0.18s ease',
          }}
        />
      ) : null}
    </div>
  );
}

