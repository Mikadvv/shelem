import React, { ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { uiAsset } from '../data/tables';

export interface TwoPieceHeaderFrameProps {
  /** Total header width in pixels */
  width: number;
  /** Visible solid header height in pixels (bottom shadow drapes softly below) */
  height: number;
  /** Stacking order */
  zIndex?: number;
  children?: ReactNode;
}

/**
 * Header frame using the exact top section extracted from Waiting Room's
 * m2-header.png (864x144: solid 0..132px + 12px soft drop shadow, without the
 * lower stepped extension tab), keeping identical metallic bevels, arc,
 * diagonal gold split, and colors across every screen.
 */
export function TwoPieceHeaderFrame({
  width,
  height,
  zIndex = 12,
  children,
}: TwoPieceHeaderFrameProps) {
  const safeH = Math.max(48, Math.round(height));
  // m2-header-top.png is 864x144 where rows 0..131 (91.7%) are solid frame and 132..143 are soft drop shadow
  const imgH = Math.round(safeH * (144 / 132));

  return (
    <View
      style={[
        styles.wrapper,
        {
          width,
          height: safeH,
          zIndex,
        },
      ]}
    >
      <Image
        source={{ uri: uiAsset('/ui-m/m2-header-top.webp'), cache: 'force-cache' }}
        style={[
          styles.bgImg,
          {
            width,
            height: imgH,
          },
        ]}
        resizeMode="stretch"
      />

      <View style={styles.foreground} pointerEvents="box-none">
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    backgroundColor: 'transparent',
    overflow: 'visible',
  },
  bgImg: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  foreground: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 5,
  },
});
