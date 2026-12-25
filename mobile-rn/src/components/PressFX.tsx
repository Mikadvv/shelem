import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

export interface PressFXProps {
  children?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Final scale while pressed (default 0.955). */
  scaleTo?: number;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'checkbox' | 'link';
  /** Corner radius of the press highlight (match the artwork button radius). */
  radius?: number;
  /** Colour of the press highlight overlay. */
  highlightColor?: string;
}

/**
 * Wraps any button so a touch gives immediate visual feedback: the button
 * springs down a touch and a soft highlight flashes over it (the RN stand-in
 * for the web hover/press effect). Works with image-based buttons too.
 */
export function PressFX({
  children,
  onPress,
  onLongPress,
  disabled,
  style,
  scaleTo = 0.955,
  accessibilityLabel,
  accessibilityRole = 'button',
  radius = 16,
  highlightColor = 'rgba(255, 255, 255, 0.16)'
}: PressFXProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(0)).current;

  const pressIn = () => {
    Animated.parallel([
      Animated.spring(scale, { toValue: scaleTo, useNativeDriver: true, friction: 6, tension: 220 }),
      Animated.timing(glow, { toValue: 1, duration: 110, useNativeDriver: true })
    ]).start();
  };
  const pressOut = () => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 5, tension: 180 }),
      Animated.timing(glow, { toValue: 0, duration: 190, useNativeDriver: true })
    ]).start();
  };

  return (
    <Animated.View style={[style, { transform: [{ scale }] }]}>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        onPressIn={pressIn}
        onPressOut={pressOut}
        disabled={disabled}
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
        style={styles.fill}
      >
        {children}
        <Animated.View
          pointerEvents="none"
          style={[styles.highlight, { opacity: glow, borderRadius: radius, backgroundColor: highlightColor }]}
        />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: {
    width: '100%',
    height: '100%'
  },
  highlight: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 236, 180, 0.55)'
  }
});

export default PressFX;
