import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { toFa } from '../theme';

export interface SeatPingBadgeProps {
  pingMs?: number | null;
  /** No successful ping within the last 5 seconds — show a red "disconnected" chip. */
  disconnected?: boolean;
  /** Font size of the "42ms" label; the badge scales with it. */
  fontSize?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Tiny network latency chip rendered on top of a seat's camera / avatar.
 *  - under 500ms  -> 3 bars, green
 *  - 500ms..1s    -> 2 bars, amber
 *  - above 1s     -> 1 bar, red
 *  - no ping for 5s -> 1 red bar + "قطع" (disconnected)
 */
export function SeatPingBadge({ pingMs, disconnected, fontSize = 8.5, style }: SeatPingBadgeProps) {
  const offline = Boolean(disconnected) || typeof pingMs !== 'number' || !isFinite(pingMs) || pingMs <= 0;
  const ms = offline ? 0 : Math.max(1, Math.round(pingMs));
  const bars = offline ? 1 : ms < 500 ? 3 : ms < 1000 ? 2 : 1;
  const color = offline ? '#f87171' : ms < 500 ? '#34d399' : ms < 1000 ? '#fbbf24' : '#f87171';
  const borderColor = offline || ms >= 1000
    ? 'rgba(248, 113, 113, 0.42)'
    : ms < 500
      ? 'rgba(52, 211, 153, 0.38)'
      : 'rgba(251, 191, 36, 0.38)';
  const barW = Math.max(2, Math.round(fontSize * 0.24));
  const barHeights = [
    Math.max(3, Math.round(fontSize * 0.42)),
    Math.max(5, Math.round(fontSize * 0.68)),
    Math.max(7, Math.round(fontSize * 0.94)),
  ];

  return (
    <View
      pointerEvents="none"
      style={[
        styles.wrap,
        {
          paddingHorizontal: Math.max(4, fontSize * 0.5),
          paddingVertical: Math.max(1.5, fontSize * 0.18),
          borderRadius: Math.max(6, fontSize * 0.95),
          gap: Math.max(3, fontSize * 0.34),
          borderColor,
        },
        style,
      ]}
    >
      <View style={styles.barsRow}>
        {barHeights.map((h, i) => {
          const on = i < bars;
          return (
            <View
              key={i}
              style={{
                width: barW,
                height: h,
                borderRadius: 1,
                backgroundColor: on ? color : 'rgba(255,255,255,0.2)',
              }}
            />
          );
        })}
      </View>
      {offline ? (
        <Text
          numberOfLines={1}
          style={{
            color: '#fca5a5',
            fontSize,
            lineHeight: fontSize * 1.18,
            fontWeight: '900',
            textShadowColor: 'rgba(0,0,0,0.8)',
            textShadowOffset: { width: 0, height: 1 },
            textShadowRadius: 1.5,
          }}
        >
          قطع
        </Text>
      ) : (
        <Text
          numberOfLines={1}
          style={{
            color: '#f8fafc',
            fontSize,
            lineHeight: fontSize * 1.18,
            fontWeight: '800',
            letterSpacing: 0.15,
            textShadowColor: 'rgba(0,0,0,0.8)',
            textShadowOffset: { width: 0, height: 1 },
            textShadowRadius: 1.5,
          }}
        >
          {toFa(ms)}
          <Text style={{ color, fontSize: Math.max(6.5, fontSize * 0.8), fontWeight: '700' }}>ms</Text>
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(3, 16, 12, 0.82)',
    borderWidth: 1,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 1.5,
  },
});

export default SeatPingBadge;
