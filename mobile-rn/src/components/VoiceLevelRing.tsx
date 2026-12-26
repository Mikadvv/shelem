import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

export interface VoiceLevelRingProps {
  /** Normalized mic volume level from 0..1 */
  level: number;
  /** Whether the user has their microphone enabled */
  active: boolean;
  /** Outer frame shape matching the parent container */
  shape: 'circle' | 'roundedSquare';
  width: number;
  height: number;
  borderRadius: number;
}

// Symmetric peak pattern so the ring reads like a media-player equalizer.
const CIRCLE_BAR_WEIGHTS = [0.42, 0.7, 1.0, 0.86, 0.58, 0.46, 0.6, 0.92, 1.0, 0.76, 0.54, 0.38];
const EDGE_BARS = [0.4, 0.65, 0.9, 1.0, 0.85, 0.7, 0.5];

/**
 * Media-player style voice visualiser wrapped around the seat frame:
 *  - a glowing pulsing ring hugging the avatar/frame edge, and
 *  - small radial equalizer bars around the perimeter that vibrate while the
 *    player is speaking (driven by the live audio level of that seat).
 *
 * Everything stays strictly INSIDE the parent bounds (the seat frame clips with
 * overflow:hidden), so the bars grow inward from the frame edge and never shift
 * neighbouring elements.
 */
export function VoiceLevelRing({
  level,
  active,
  shape,
  width,
  height,
  borderRadius,
}: VoiceLevelRingProps) {
  const pulse = useRef(new Animated.Value(0)).current;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0));
  const speaking = active && clamped > 0.03;

  useEffect(() => {
    const target = speaking ? Math.min(1, Math.max(0.25, clamped * 1.5)) : active ? 0.12 : 0;
    Animated.timing(pulse, {
      toValue: target,
      duration: speaking ? 90 : 200,
      useNativeDriver: false,
    }).start();
  }, [active, clamped, speaking, pulse]);

  if (!active || width <= 0 || height <= 0) return null;

  const safeW = Math.max(40, Math.round(width));
  const safeH = Math.max(40, Math.round(height));
  const ringColor = pulse.interpolate({
    inputRange: [0, 0.2, 1],
    outputRange: ['rgba(52,211,153,0)', 'rgba(52,211,153,0.5)', 'rgba(110,231,183,1)'],
  });
  const ringWidth = speaking ? Math.max(2, Math.min(4, 1.8 + clamped * 2.4)) : 1.4;

  const barColor = speaking ? '#5eead4' : 'rgba(167,243,208,0.55)';

  if (shape === 'circle') {
    const cx = safeW / 2;
    const cy = safeH / 2;
    const maxLen = Math.max(5, Math.round(Math.min(safeW, safeH) * 0.085));
    const radius = Math.min(safeW, safeH) / 2 - 1; // outer edge of the bars = frame edge
    const barW = Math.max(2, Math.min(4, Math.round(safeW * 0.03)));
    const n = CIRCLE_BAR_WEIGHTS.length;
    const ringR = radius - maxLen;
    return (
      <View pointerEvents="none" style={[styles.overlay, { width: safeW, height: safeH, borderRadius }]}>
        <Animated.View
          style={[
            styles.ring,
            {
              left: (safeW - ringR * 2) / 2,
              top: (safeH - ringR * 2) / 2,
              width: ringR * 2,
              height: ringR * 2,
              borderRadius: ringR,
              borderWidth: ringWidth,
              borderColor: ringColor,
              opacity: speaking ? 1 : 0.55,
            },
          ]}
        />
        {CIRCLE_BAR_WEIGHTS.map((w, i) => {
          const dyn = speaking ? Math.max(0.18, Math.min(1, clamped * w * 1.7)) : 0.14;
          const len = Math.max(2, Math.round(maxLen * dyn));
          const deg = (i / n) * 360;
          const centerOffset = radius - maxLen / 2; // container centre radius (bars grow inward from the edge)
          return (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: cx - barW / 2,
                top: cy - maxLen / 2,
                width: barW,
                height: maxLen,
                alignItems: 'center',
                transform: [{ rotate: `${deg}deg` }, { translateY: -centerOffset }],
              }}
            >
              <View
                style={{
                  width: barW,
                  height: len,
                  borderRadius: barW / 2,
                  backgroundColor: barColor,
                }}
              />
            </View>
          );
        })}
      </View>
    );
  }

  // roundedSquare (game-table seat frames): glowing ring + two edge equalizers (top & bottom).
  const maxBarH = Math.max(5, Math.round(safeH * 0.075));
  const barW = Math.max(2, Math.min(4, Math.round(safeW * 0.03)));
  const rowW = Math.min(safeW * 0.62, 140);
  return (
    <View pointerEvents="none" style={[styles.overlay, { width: safeW, height: safeH, borderRadius }]}>
      <Animated.View
        style={[
          styles.ring,
          {
            width: safeW,
            height: safeH,
            borderRadius,
            borderWidth: ringWidth,
            borderColor: ringColor,
            opacity: speaking ? 1 : 0.55,
          },
        ]}
      />
      {(['top', 'bottom'] as const).map((edge) => (
        <View
          key={edge}
          style={{
            position: 'absolute',
            left: (safeW - rowW) / 2,
            [edge]: Math.max(3, Math.round(safeH * 0.04)),
            width: rowW,
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-around',
            height: maxBarH,
          }}
        >
          {EDGE_BARS.map((w, i) => {
            const dyn = speaking ? Math.max(0.16, Math.min(1, clamped * w * 1.7)) : 0.14;
            const len = Math.max(2, Math.round(maxBarH * dyn));
            return (
              <View
                key={i}
                style={{
                  width: barW,
                  height: len,
                  borderRadius: barW / 2,
                  backgroundColor: barColor,
                }}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    top: 0,
    overflow: 'hidden',
  },
  ring: {
    position: 'absolute',
  },
});

export default VoiceLevelRing;
