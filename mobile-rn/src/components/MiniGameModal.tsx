import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useI18n } from '../i18n';
import { JokerJumpMiniGame } from './BootSyncScreen';

/**
 * Lobby mini-game entry: the same Joker Jump (پرش جوکر) mini-game that runs
 * behind the boot gate, playable at any time from the lobby card.
 */
export function MiniGameModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useI18n();
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>{t('kmini_modal_title')}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel={t('kzh0hg0')}>
              <Text style={styles.closeTxt}>✕</Text>
            </TouchableOpacity>
          </View>
          <JokerJumpMiniGame />
        </View>
      </View>
    </Modal>;
}
const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16
  },
  card: {
    width: '100%',
    maxWidth: 430,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#d2b47c',
    backgroundColor: '#07241d',
    padding: 10,
    gap: 8
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingTop: 2
  },
  title: {
    color: '#f5d87d',
    fontSize: 15,
    fontWeight: '900'
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 216, 125, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.45)'
  },
  closeTxt: {
    color: '#f5d87d',
    fontSize: 14,
    fontWeight: '900'
  }
});
