import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii, shadows } from '../../src/theme/tokens';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const BAR_PADDING = 5;

interface FloatingTabBarProps {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  emitter: {
    emit: (options: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }) => { defaultPrevented?: boolean };
  };
  navigateToTab: (routeKey: string) => void;
}

const TAB_CONFIG: Record<
  string,
  {
    label: string;
    activeIcon: keyof typeof Ionicons.glyphMap;
    idleIcon: keyof typeof Ionicons.glyphMap;
  }
> = {
  crops: { label: 'Siembras', activeIcon: 'leaf', idleIcon: 'leaf-outline' },
  catalog: { label: 'Catálogo', activeIcon: 'grid', idleIcon: 'grid-outline' },
  profile: { label: 'Perfil', activeIcon: 'person', idleIcon: 'person-outline' },
};

function TabIconAnimated({
  name,
  color,
  focused,
}: {
  name: keyof typeof Ionicons.glyphMap;
  color: string;
  focused: boolean;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!focused) {
      scale.setValue(1);
      return;
    }
    scale.setValue(0.92);
    Animated.sequence([
      Animated.spring(scale, {
        toValue: 1.12,
        tension: 280,
        friction: 14,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.spring(scale, {
        toValue: 1,
        tension: 240,
        friction: 18,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [focused, scale]);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Ionicons name={name} size={19} color={color} />
    </Animated.View>
  );
}

function FloatingPillTabBar({ state, emitter, navigateToTab }: FloatingTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 12);
  const [innerWidth, setInnerWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const hasMeasuredRef = useRef(false);

  const count = Math.max(1, state.routes.length);
  const slotWidth = innerWidth > 0 ? innerWidth / count : 0;

  useEffect(() => {
    if (slotWidth <= 0) return;
    const targetX = state.index * slotWidth;
    if (!hasMeasuredRef.current) {
      translateX.setValue(targetX);
      hasMeasuredRef.current = true;
      return;
    }
    Animated.spring(translateX, {
      toValue: targetX,
      tension: 200,
      friction: 22,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [state.index, slotWidth, translateX]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = Math.max(0, event.nativeEvent.layout.width - BAR_PADDING * 2);
    if (Math.abs(nextWidth - innerWidth) > 0.5) {
      setInnerWidth(nextWidth);
    }
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.floatingWrap, { paddingBottom: bottomPad }]}
    >
      <View style={[styles.pillBar, shadows.floating]} onLayout={handleLayout}>
        {slotWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.slidingPill,
              {
                width: slotWidth,
                transform: [{ translateX }],
              },
            ]}
          />
        ) : null}

        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const config = TAB_CONFIG[route.name] ?? {
            label: route.name,
            activeIcon: 'ellipse' as const,
            idleIcon: 'ellipse-outline' as const,
          };

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          const tint = isFocused ? colors.surface : 'rgba(243, 241, 235, 0.54)';

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={config.label}
              style={styles.tabItem}
            >
              <TabIconAnimated
                name={isFocused ? config.activeIcon : config.idleIcon}
                color={tint}
                focused={isFocused}
              />
              <Text
                style={[styles.tabLabel, isFocused ? styles.tabLabelActive : styles.tabLabelIdle]}
                numberOfLines={1}
              >
                {config.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingPillTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        animation: 'fade',
      }}
    >
      <Tabs.Screen name="crops" options={{ title: 'Siembras' }} />
      <Tabs.Screen name="catalog" options={{ title: 'Catálogo' }} />
      <Tabs.Screen name="profile" options={{ title: 'Perfil' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  floatingWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  pillBar: {
    width: '100%',
    maxWidth: 336,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.text,
    borderRadius: radii.pill,
    padding: BAR_PADDING,
    position: 'relative',
    overflow: 'hidden',
  },
  slidingPill: {
    position: 'absolute',
    top: BAR_PADDING,
    bottom: BAR_PADDING,
    left: BAR_PADDING,
    backgroundColor: 'rgba(243, 241, 235, 0.16)',
    borderRadius: radii.pill,
  },
  tabItem: {
    flex: 1,
    minWidth: 0,
    minHeight: 50,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 6,
    zIndex: 1,
  },
  tabLabel: {
    fontSize: 11,
    letterSpacing: 0.1,
  },
  tabLabelActive: {
    fontFamily: fonts.sansBold,
    color: colors.surface,
  },
  tabLabelIdle: {
    fontFamily: fonts.sansMedium,
    color: 'rgba(243, 241, 235, 0.54)',
  },
});
