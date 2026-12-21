import React, { useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CardBackId, getCardBackUri, getCardImageUri } from '../data/tables';
import { SUIT_SYMBOLS } from '../game/shelemEngine';
import type { Card } from '../types';

export type CardImpactKind = 'normal' | 'trump' | 'cut' | 'joker';

interface CardViewProps {
  card?: Card;
  faceDown?: boolean;
  cardBack?: CardBackId;
  width?: number;
  height?: number;
  selected?: boolean;
  disabled?: boolean;
  slamGlow?: CardImpactKind;
  onPress?: () => void;
}

function rankLabel(card: Card): string {
  if (card.suit === 'joker' || card.rank === 'JOKER_RED' || card.rank === 'JOKER_BLACK') return 'JK';
  return card.rank;
}

export function CardView({
  card,
  faceDown = false,
  cardBack = 'saltanat',
  width = 64,
  height = 93,
  selected = false,
  disabled = false,
  slamGlow = 'normal',
  onPress,
}: CardViewProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const uri = faceDown || !card ? getCardBackUri(cardBack) : getCardImageUri(card);
  const isRed = Boolean(
    card && (card.suit === 'hearts' || card.suit === 'diamonds' || card.rank === 'JOKER_RED')
  );
  const radius = Math.max(5, Math.round(width * 0.1));

  const body = (
    <View
      style={[
        styles.wrap,
        { width, height, borderRadius: radius },
        slamGlow === 'trump' && styles.glowTrump,
        slamGlow === 'cut' && styles.glowCut,
        slamGlow === 'joker' && styles.glowJoker,
        selected && styles.selected,
        disabled && styles.disabledWrap,
      ]}
    >
      {!imgFailed ? (
        <View pointerEvents="none" style={styles.image}>
          <Image
            source={{ uri, cache: 'force-cache' }}
            style={styles.image}
            resizeMode={faceDown || !card ? 'cover' : 'contain'}
            onError={() => setImgFailed(true)}
          />
        </View>
      ) : (
        <View style={styles.fallback}>
          {faceDown || !card ? (
            <Text style={styles.backText}>شاه</Text>
          ) : (
            <>
              <Text style={[styles.fallbackRank, { color: isRed ? '#c81e1e' : '#111827' }]}>
                {rankLabel(card)}
              </Text>
              <Text style={[styles.fallbackSuit, { color: isRed ? '#c81e1e' : '#111827' }]}>
                {SUIT_SYMBOLS[card.suit]}
              </Text>
            </>
          )}
        </View>
      )}
      {disabled ? <View pointerEvents="none" style={styles.illegalOverlay} /> : null}
    </View>
  );

  if (!onPress) return body;

  return (
    <TouchableOpacity activeOpacity={0.86} disabled={disabled} onPress={onPress}>
      {body}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    backgroundColor: '#fffdf6',
    borderWidth: 0.6,
    borderColor: 'rgba(30,22,10,0.28)',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: -2, height: 2 },
    shadowOpacity: 0.56,
    shadowRadius: 5,
  },
  selected: {
    borderColor: '#f5d87d',
    borderWidth: 2.5,
    shadowColor: '#f5d87d',
    shadowOpacity: 0.85,
    shadowRadius: 10,
  },
  disabledWrap: {
    backgroundColor: '#7b807d',
    borderColor: 'rgba(18,22,20,0.65)',
  },
  illegalOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(14, 18, 17, 0.48)',
  },
  glowTrump: {
    borderColor: '#f5d87d',
    borderWidth: 2.2,
    shadowColor: '#f5d87d',
    shadowOpacity: 0.8,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
  },
  glowCut: {
    borderColor: '#fbbf24',
    borderWidth: 2.5,
    shadowColor: '#f59e0b',
    shadowOpacity: 0.95,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
  },
  glowJoker: {
    borderColor: '#fb7185',
    borderWidth: 2.5,
    shadowColor: '#f43f5e',
    shadowOpacity: 0.95,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
  },
  image: {
    width: '100%',
    height: '100%',
  },
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fffdf6',
  },
  backText: {
    color: '#0f5c41',
    fontWeight: '900',
    fontSize: 12,
  },
  fallbackRank: {
    fontWeight: '900',
    fontSize: 16,
  },
  fallbackSuit: {
    fontSize: 18,
  },
});
