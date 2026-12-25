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

const BAR_WEIGHTS = [0.55, 0.9, 1.0, 0.85, 0.5];

/**
 * Compact media-player-style voice level ring + 5-bar micro equalizer.
 * Intentionally avoids zIndex so Android SeatFrame keeps predictable child order.
 * Kept strictly inside the parent frame bounds so neighboring elements never shift.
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
    const target = speaking ? Math.min(1, Math.max(0.22, clamped * 1.45)) : active ? 0.14 : 0;
    Animated.timing(pulse, {
      toValue: target,
      duration: speaking ? 110 : 220,
      useNativeDriver: false,
    }).start();
  }, [active, clamped, speaking, pulse]);

  if (!active || width <= 0 || height <= 0) return null;

  const pillHeight = Math.max(11, Math.min(15, Math.round(height * 0.2)));
  const maxBarH = Math.max(6, pillHeight - 5);
  const barW = Math.max(2, Math.min(3, Math.round(width * 0.038)));
  const borderColor = pulse.interpolate({
    inputRange: [0, 0.2, 1],
    outputRange: ['rgba(52,211,153,0)', 'rgba(52,211,153,0.45)', 'rgba(110,231,183,0.98)'],
  });
  const borderWidth = speaking ? Math.max(1.8, Math.min(3.2, 1.6 + clamped * 2.1)) : 1.2;
  const bottomOffset = shape === 'circle' ? Math.max(3, Math.round(height * 0.06)) : Math.max(3, Math.round(height * 0.05));

  return (
    <View
      pointerEvents="none"
      style={[
        styles.overlay,
        {
          width,
          height,
          borderRadius,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.ring,
          {
            width,
            height,
            borderRadius,
            borderWidth,
            borderColor,
            opacity: speaking ? 1 : 0.65,
          },
        ]}
      />
      <View
        style={[
          styles.eqWrap,
          {
            bottom: bottomOffset,
            height: pillHeight,
            borderRadius: pillHeight / 2,
            paddingHorizontal: shape === 'circle' ? 5 : 4,
          },
        ]}
      >
        {BAR_WEIGHTS.map((weight, idx) => {
          const dynamic = speaking ? Math.max(0.24, Math.min(1, clamped * weight * 1.65)) : 0.22;
          const barH = Math.max(2.5, Math.round(maxBarH * dynamic));
          return (
            <View
              key={idx}
              style={{
                width: barW,
                height: barH,
                borderRadius: barW / 2,
                backgroundColor: speaking ? '#5eead4' : 'rgba(167,243,208,0.65)',
              }}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    top: 0,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  ring: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  eqWrap: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 2,
    paddingBottom: 2.5,
    backgroundColor: 'rgba(3, 19, 14, 0.72)',
    borderWidth: 0.75,
    borderColor: 'rgba(94, 234, 212, 0.45)',
  },
});

export default VoiceLevelRing;
