import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { toFa } from '../theme';

export interface SeatPingBadgeProps {
  pingMs?: number | null;
  /** Font size of the "42ms" label; the badge scales with it. */
  fontSize?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Tiny network latency chip rendered on top of a seat's camera / avatar.
 * Green ≤ 90ms, amber ≤ 180ms, red above. Hidden while no measurement exists.
 */
export function SeatPingBadge({ pingMs, fontSize = 9, style }: SeatPingBadgeProps) {
  if (typeof pingMs !== 'number' || !isFinite(pingMs) || pingMs <= 0) return null;
  const ms = Math.max(1, Math.round(pingMs));
  const color = ms > 180 ? '#f87171' : ms > 90 ? '#fbbf24' : '#4ade80';
  const dot = Math.max(4, fontSize * 0.52);
  return (
    <View
      pointerEvents="none"
      style={[
        styles.wrap,
        {
          paddingHorizontal: fontSize * 0.42,
          paddingVertical: fontSize * 0.12,
          borderRadius: fontSize * 1.2,
          gap: fontSize * 0.28,
        },
        style,
      ]}
    >
      <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color }} />
      <Text
        numberOfLines={1}
        style={{
          color,
          fontSize,
          lineHeight: fontSize * 1.22,
          fontWeight: '800',
          textShadowColor: 'rgba(0,0,0,0.85)',
          textShadowOffset: { width: 0, height: 1 },
          textShadowRadius: 2,
        }}
      >
        {toFa(ms)}ms
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(4, 20, 14, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
});

export default SeatPingBadge;
