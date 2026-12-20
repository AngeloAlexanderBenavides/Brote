import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { colors, fonts, radii } from '../theme/tokens';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

interface ScreenFadeViewProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  offsetY?: number;
  duration?: number;
}

export function ScreenFadeView({
  children,
  style,
  offsetY = 10,
  duration = 220,
}: ScreenFadeViewProps) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(offsetY)).current;

  useFocusEffect(
    useCallback(() => {
      opacity.setValue(0.01);
      translateY.setValue(offsetY);

      const anim = Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]);
      anim.start();

      return () => {
        anim.stop();
      };
    }, [opacity, translateY, offsetY, duration])
  );

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

interface FadeSlideInProps {
  children: React.ReactNode;
  triggerKey?: string | number;
  offsetY?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}

export function FadeSlideIn({
  children,
  triggerKey,
  offsetY = 8,
  duration = 200,
  style,
}: FadeSlideInProps) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(offsetY)).current;

  useEffect(() => {
    opacity.setValue(0.01);
    translateY.setValue(offsetY);

    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]);
    anim.start();

    return () => {
      anim.stop();
    };
  }, [triggerKey, opacity, translateY, offsetY, duration]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

const RawAnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface AnimatedPressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  children?: React.ReactNode;
}

export function AnimatedPressable({
  style,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  disabled,
  children,
  ...rest
}: AnimatedPressableProps) {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn: PressableProps['onPressIn'] = (event) => {
    if (!disabled) {
      Animated.spring(scale, {
        toValue: scaleTo,
        tension: 280,
        friction: 20,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start();
    }
    onPressIn?.(event);
  };

  const handlePressOut: PressableProps['onPressOut'] = (event) => {
    Animated.spring(scale, {
      toValue: 1,
      tension: 280,
      friction: 20,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
    onPressOut?.(event);
  };

  return (
    <RawAnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[style, { transform: [{ scale }] }]}
    >
      {children}
    </RawAnimatedPressable>
  );
}

export interface SegmentedOption<T extends string> {
  key: T;
  label: string;
}

interface SlidingSegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  style?: StyleProp<ViewStyle>;
}

const SEGMENT_PADDING = 4;

export function SlidingSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: SlidingSegmentedControlProps<T>) {
  const [innerWidth, setInnerWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const hasMeasuredRef = useRef(false);

  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.key === value)
  );
  const slotWidth = options.length > 0 && innerWidth > 0 ? innerWidth / options.length : 0;

  useEffect(() => {
    if (slotWidth <= 0) return;
    const targetX = activeIndex * slotWidth;
    if (!hasMeasuredRef.current) {
      translateX.setValue(targetX);
      hasMeasuredRef.current = true;
      return;
    }
    Animated.spring(translateX, {
      toValue: targetX,
      tension: 210,
      friction: 22,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [activeIndex, slotWidth, translateX]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = Math.max(0, event.nativeEvent.layout.width - SEGMENT_PADDING * 2);
    if (Math.abs(nextWidth - innerWidth) > 0.5) {
      setInnerWidth(nextWidth);
    }
  };

  return (
    <View style={[styles.segmentContainer, style]} onLayout={handleLayout}>
      {slotWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.segmentIndicator,
            {
              width: slotWidth,
              transform: [{ translateX }],
            },
          ]}
        />
      ) : null}
      {options.map((option) => {
        const active = option.key === value;
        return (
          <Pressable
            key={option.key}
            style={styles.segmentOption}
            onPress={() => onChange(option.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <Text
              style={[styles.segmentText, active && styles.segmentTextActive]}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.pill,
    padding: SEGMENT_PADDING,
    position: 'relative',
    overflow: 'hidden',
  },
  segmentIndicator: {
    position: 'absolute',
    top: SEGMENT_PADDING,
    bottom: SEGMENT_PADDING,
    left: SEGMENT_PADDING,
    backgroundColor: colors.card,
    borderRadius: radii.pill,
    shadowColor: '#111513',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  segmentOption: {
    flex: 1,
    minWidth: 0,
    minHeight: 38,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    zIndex: 1,
  },
  segmentText: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.textMuted,
  },
  segmentTextActive: {
    fontFamily: fonts.sansBold,
    color: colors.text,
  },
});
