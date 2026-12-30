import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { triggerTapHaptic } from '@/lib/haptics';
import { AppRadius, AppShadows, AppTypography } from '@/theme/tokens';
import { useAppTheme } from '@/theme/useAppTheme';

const KNOB_SIZE = 46;
const TRACK_PADDING = 4;

interface SwipeToConfirmProps {
  title: string;
  onConfirm: () => void;
  disabled?: boolean;
  loading?: boolean;
}

/**
 * Prevents accidental pocket taps by requiring a horizontal drag past 65% of the track
 * while preserving screen-reader activate action support.
 */
export function SwipeToConfirm({
  title,
  onConfirm,
  disabled = false,
  loading = false,
}: SwipeToConfirmProps) {
  const { colors } = useAppTheme();
  const [trackWidth, setTrackWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const maxTravelRef = useRef(0);
  const triggeredRef = useRef(false);
  const isDisabled = disabled || loading;

  const onTrackLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setTrackWidth(w);
    maxTravelRef.current = Math.max(0, w - KNOB_SIZE - TRACK_PADDING * 2);
  };

  const resetKnob = () => {
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: false,
      bounciness: 6,
    }).start();
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !isDisabled,
        onMoveShouldSetPanResponder: (_, gesture) =>
          !isDisabled && Math.abs(gesture.dx) > 4,
        onPanResponderGrant: () => {
          triggeredRef.current = false;
        },
        onPanResponderMove: (_, gesture) => {
          if (isDisabled) return;
          const maxTravel = maxTravelRef.current;
          const clamped = Math.max(0, Math.min(gesture.dx, maxTravel));
          translateX.setValue(clamped);
        },
        onPanResponderRelease: (_, gesture) => {
          if (isDisabled || triggeredRef.current) {
            resetKnob();
            return;
          }
          const maxTravel = maxTravelRef.current;
          const threshold = maxTravel > 0 ? maxTravel * 0.65 : 120;
          if (gesture.dx >= threshold) {
            triggeredRef.current = true;
            triggerTapHaptic('medium');
            Animated.timing(translateX, {
              toValue: maxTravel,
              duration: 120,
              useNativeDriver: false,
            }).start(() => {
              onConfirm();
              resetKnob();
            });
          } else {
            resetKnob();
          }
        },
        onPanResponderTerminate: () => {
          resetKnob();
        },
      }),
    [isDisabled, onConfirm, translateX],
  );

  const labelOpacity =
    trackWidth > 0
      ? translateX.interpolate({
          inputRange: [0, Math.max(1, maxTravelRef.current * 0.55)],
          outputRange: [1, 0.18],
          extrapolate: 'clamp',
        })
      : 1;

  return (
    <View
      onLayout={onTrackLayout}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint="Swipe right to confirm"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      accessibilityActions={[{ name: 'activate', label: title }]}
      onAccessibilityAction={(event) => {
        if (!isDisabled && event.nativeEvent.actionName === 'activate') {
          onConfirm();
        }
      }}
      style={[
        styles.track,
        AppShadows.sm,
        {
          backgroundColor: isDisabled ? colors.surfaceMuted : colors.primarySoft,
          borderColor: isDisabled ? colors.borderStrong : colors.primary,
          opacity: isDisabled ? 0.6 : 1,
        },
      ]}>
      <Animated.View style={[styles.labelWrap, { opacity: labelOpacity }]} pointerEvents="none">
        {loading ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Text
            style={[
              styles.label,
              { color: isDisabled ? colors.textMuted : colors.primary },
            ]}
            numberOfLines={1}>
            {title}
          </Text>
        )}
      </Animated.View>

      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.knob,
          {
            backgroundColor: isDisabled ? colors.textMuted : colors.primary,
            transform: [{ translateX }],
          },
        ]}>
        <Ionicons name="chevron-forward" size={22} color="#FFFFFF" />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: KNOB_SIZE + TRACK_PADDING * 2,
    borderRadius: AppRadius.pill,
    borderWidth: 1.5,
    padding: TRACK_PADDING,
    justifyContent: 'center',
    overflow: 'hidden',
    width: '100%',
  },
  labelWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: KNOB_SIZE + 8,
    paddingRight: 16,
  },
  label: {
    ...AppTypography.bodySmall,
    fontWeight: '800',
  },
  knob: {
    width: KNOB_SIZE,
    height: KNOB_SIZE,
    borderRadius: KNOB_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
