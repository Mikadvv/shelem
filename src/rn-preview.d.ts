declare module 'react-native' {
  import type { ComponentType, ReactNode } from 'react';

  export type ViewStyle = Record<string, unknown>;
  export type TextStyle = Record<string, unknown>;
  export type ImageStyle = Record<string, unknown>;
  export type StyleProp<T> = T | Array<T | false | null | undefined> | false | null | undefined;

  export const Platform: {
    OS: 'web' | 'ios' | 'android';
    select: <T>(spec: { web?: T; ios?: T; android?: T; default?: T }) => T;
  };

  export const BackHandler: {
    addEventListener: (event: string, handler: () => boolean) => { remove: () => void };
  };

  export function useWindowDimensions(): {
    width: number;
    height: number;
    scale: number;
    fontScale: number;
  };

  export const Easing: {
    out: (fn: (t: number) => number) => (t: number) => number;
    in: (fn: (t: number) => number) => (t: number) => number;
    inOut: (fn: (t: number) => number) => (t: number) => number;
    cubic: (t: number) => number;
    ease: (t: number) => number;
    linear: (t: number) => number;
  };

  export interface AnimatedCompositeAnimation {
    start: (cb?: (result?: { finished: boolean }) => void) => void;
    stop?: () => void;
  }

  export interface LayoutChangeEvent {
    nativeEvent: {
      layout: { x: number; y: number; width: number; height: number };
    };
  }

  export const Animated: {
    Value: new (value: number) => {
      interpolate: (config: { inputRange: number[]; outputRange: Array<string | number> }) => unknown;
      setValue: (value: number) => void;
      stopAnimation: (cb?: (value: number) => void) => void;
    };
    timing: (
      value: unknown,
      config: { toValue: number; duration: number; delay?: number; easing?: (t: number) => number; useNativeDriver: boolean }
    ) => AnimatedCompositeAnimation;
    spring: (
      value: unknown,
      config: { toValue: number; friction?: number; tension?: number; speed?: number; bounciness?: number; useNativeDriver: boolean }
    ) => AnimatedCompositeAnimation;
    delay: (time: number) => AnimatedCompositeAnimation;
    loop: (animation: AnimatedCompositeAnimation, config?: { iterations?: number; resetBeforeIteration?: boolean }) => AnimatedCompositeAnimation;
    parallel: (animations: AnimatedCompositeAnimation[], config?: { stopTogether?: boolean }) => AnimatedCompositeAnimation;
    sequence: (animations: AnimatedCompositeAnimation[]) => AnimatedCompositeAnimation;
    View: ComponentType<{
      children?: ReactNode;
      pointerEvents?: 'auto' | 'none' | 'box-none' | 'box-only';
      style?: StyleProp<ViewStyle>;
      onLayout?: (event: LayoutChangeEvent) => void;
      [key: string]: unknown;
    }>;
  };

  export const PanResponder: {
    create: (config: Record<string, unknown>) => { panHandlers: Record<string, unknown> };
  };

  export const StyleSheet: {
    create: <T extends Record<string, Record<string, unknown>>>(styles: T) => T;
    absoluteFill: Record<string, unknown>;
    absoluteFillObject: {
      position: 'absolute';
      left: 0;
      right: 0;
      top: 0;
      bottom: 0;
    };
  };

  export const View: ComponentType<{
    children?: ReactNode;
    style?: StyleProp<ViewStyle>;
    pointerEvents?: 'auto' | 'none' | 'box-none' | 'box-only';
    onLayout?: (event: LayoutChangeEvent) => void;
    testID?: string;
  }>;

  export const SafeAreaView: ComponentType<{
    children?: ReactNode;
    style?: StyleProp<ViewStyle>;
  }>;

  export const StatusBar: ComponentType<{
    barStyle?: 'light-content' | 'dark-content' | 'default';
    backgroundColor?: string;
  }>;

  export const Text: ComponentType<{
    children?: ReactNode;
    style?: StyleProp<TextStyle>;
    numberOfLines?: number;
    onLayout?: (event: LayoutChangeEvent) => void;
  }>;

  export const TouchableOpacity: ComponentType<{
    children?: ReactNode;
    style?: StyleProp<ViewStyle>;
    activeOpacity?: number;
    disabled?: boolean;
    onPress?: () => void;
    accessibilityLabel?: string;
  }>;

  export const Pressable: ComponentType<{
    children?: ReactNode;
    style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
    disabled?: boolean;
    onPress?: () => void;
    accessibilityLabel?: string;
  }>;

  export const ScrollView: ComponentType<{
    children?: ReactNode;
    horizontal?: boolean;
    showsHorizontalScrollIndicator?: boolean;
    showsVerticalScrollIndicator?: boolean;
    style?: StyleProp<ViewStyle>;
    contentContainerStyle?: StyleProp<ViewStyle>;
    refreshControl?: ReactNode;
  }>;

  export const RefreshControl: ComponentType<{
    refreshing: boolean;
    tintColor?: string;
    onRefresh?: () => void;
  }>;

  export const ActivityIndicator: ComponentType<{
    size?: 'small' | 'large' | number;
    color?: string;
    style?: StyleProp<ViewStyle>;
  }>;

  export const Modal: ComponentType<{
    visible?: boolean;
    transparent?: boolean;
    animationType?: 'none' | 'slide' | 'fade';
    onRequestClose?: () => void;
    children?: ReactNode;
  }>;

  export const KeyboardAvoidingView: ComponentType<{
    behavior?: 'height' | 'position' | 'padding';
    style?: StyleProp<ViewStyle>;
    children?: ReactNode;
  }>;

  export const TextInput: ComponentType<{
    value?: string;
    onChangeText?: (text: string) => void;
    placeholder?: string;
    placeholderTextColor?: string;
    autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
    autoCorrect?: boolean;
    keyboardType?: string;
    textAlign?: 'left' | 'right' | 'center';
    maxLength?: number;
    secureTextEntry?: boolean;
    editable?: boolean;
    multiline?: boolean;
    style?: StyleProp<TextStyle>;
    onSubmitEditing?: () => void;
  }>;

  export const Image: ComponentType<{
    source: { uri: string; cache?: string } | number;
    style?: StyleProp<ImageStyle>;
    resizeMode?: 'cover' | 'contain' | 'stretch' | 'repeat' | 'center';
    onError?: () => void;
  }>;

  export const ImageBackground: ComponentType<{
    source: { uri: string; cache?: string } | number;
    style?: StyleProp<ViewStyle>;
    imageStyle?: StyleProp<ImageStyle>;
    resizeMode?: 'cover' | 'contain' | 'stretch' | 'repeat' | 'center';
    children?: ReactNode;
  }>;

  export function FlatList<T>(props: {
    data: T[];
    keyExtractor: (item: T, index: number) => string;
    renderItem: (info: { item: T; index: number }) => ReactNode;
    ListEmptyComponent?: ReactNode;
    style?: StyleProp<ViewStyle>;
    contentContainerStyle?: StyleProp<ViewStyle>;
    showsVerticalScrollIndicator?: boolean;
  }): ReactNode;
}
