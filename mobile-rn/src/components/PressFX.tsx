import React, { useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

export interface PressFXProps {
  children?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Final scale while pressed (default 0.955). */
  scaleTo?: number;
  /** Subtle scale-up on hover (web) matching web app gate buttons. */
  hoverScale?: number;
  /** Enable golden hover/focus halo matching the web LoginScreen buttons. */
  hoverGlow?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'checkbox' | 'link';
  /** Corner radius of the press highlight (match the artwork button radius). */
  radius?: number;
  /** Colour of the press highlight overlay. */
  highlightColor?: string;
  /** Optional inset bounds when the child PNG includes transparent shadow padding. */
  hoverInset?: {
    left?: number | `${number}%`;
    right?: number | `${number}%`;
    top?: number | `${number}%`;
    bottom?: number | `${number}%`;
  };
}

/**
 * Wraps any button so a touch or mouse hover gives immediate visual feedback:
 * spring down on press, optional golden lift & specular halo on hover (matching
 * the web app `.gate-hit:hover` feel). Works seamlessly with image buttons.
 */
export function PressFX({
  children,
  onPress,
  onLongPress,
  disabled,
  style,
  scaleTo = 0.955,
  hoverScale = 1.022,
  hoverGlow = false,
  accessibilityLabel,
  accessibilityRole = 'button',
  radius = 16,
  highlightColor = 'rgba(255, 255, 255, 0.16)',
  hoverInset
}: PressFXProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const hover = useRef(new Animated.Value(0)).current;
  const [hovered, setHovered] = useState(false);

  const pressIn = () => {
    Animated.parallel([
      Animated.spring(scale, { toValue: scaleTo, useNativeDriver: Platform.OS !== 'web', friction: 6, tension: 220 }),
      Animated.timing(glow, { toValue: 1, duration: 110, useNativeDriver: Platform.OS !== 'web' })
    ]).start();
  };
  const pressOut = () => {
    const restScale = hovered && hoverGlow && !disabled ? hoverScale : 1;
    Animated.parallel([
      Animated.spring(scale, { toValue: restScale, useNativeDriver: Platform.OS !== 'web', friction: 5, tension: 180 }),
      Animated.timing(glow, { toValue: 0, duration: 190, useNativeDriver: Platform.OS !== 'web' })
    ]).start();
  };
  const handleHoverIn = () => {
    if (disabled) return;
    setHovered(true);
    if (!hoverGlow) return;
    Animated.parallel([
      Animated.spring(scale, { toValue: hoverScale, useNativeDriver: Platform.OS !== 'web', friction: 6, tension: 220 }),
      Animated.timing(hover, { toValue: 1, duration: 140, useNativeDriver: Platform.OS !== 'web' })
    ]).start();
  };
  const handleHoverOut = () => {
    setHovered(false);
    if (!hoverGlow) return;
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: Platform.OS !== 'web', friction: 6, tension: 200 }),
      Animated.timing(hover, { toValue: 0, duration: 160, useNativeDriver: Platform.OS !== 'web' })
    ]).start();
  };

  const insetStyle = hoverInset
    ? {
        left: hoverInset.left ?? 0,
        right: hoverInset.right ?? 0,
        top: hoverInset.top ?? 0,
        bottom: hoverInset.bottom ?? 0,
      }
    : null;

  return (
    <Animated.View
      style={[
        style,
        hoverGlow && hovered && !disabled && !hoverInset ? styles.hoverShadow : null,
        { transform: [{ scale }] },
      ] as any}
    >
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        onPressIn={pressIn}
        onPressOut={pressOut}
        {...({
          onHoverIn: handleHoverIn,
          onHoverOut: handleHoverOut,
        } as any)}
        disabled={disabled}
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
        style={styles.fill}
      >
        {children}
        {hoverGlow ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.hoverOverlay,
              insetStyle,
              { opacity: hover, borderRadius: radius },
            ]}
          >
            <View style={[styles.hoverSpecular, { borderRadius: Math.max(4, radius - 2) }]} />
          </Animated.View>
        ) : null}
        <Animated.View
          pointerEvents="none"
          style={[styles.highlight, insetStyle, { opacity: glow, borderRadius: radius, backgroundColor: highlightColor }]}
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
  hoverShadow: {
    shadowColor: '#ffc45c',
    shadowOpacity: 0.72,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  hoverOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 224, 140, 0.72)',
    backgroundColor: 'rgba(255, 232, 166, 0.11)',
    overflow: 'hidden',
  },
  hoverSpecular: {
    position: 'absolute',
    left: 4,
    right: 4,
    top: 2,
    height: '38%',
    backgroundColor: 'rgba(255, 252, 238, 0.16)',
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
