import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { triggerTapHaptic } from '@/lib/haptics';
import { AppMotion } from '@/theme/tokens';

const isTestEnv = typeof process !== 'undefined' && typeof process.env?.JEST_WORKER_ID === 'string';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(isTestEnv);

  useEffect(() => {
    if (isTestEnv) return;
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduced(enabled);
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      if (mounted) setReduced(enabled);
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  return reduced;
}

interface FadeInViewProps {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  offsetY?: number;
  style?: StyleProp<ViewStyle>;
}

export function FadeInView({
  children,
  delay = 0,
  duration = AppMotion.normal,
  offsetY = 12,
  style,
}: FadeInViewProps) {
  const reducedMotion = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));

  useEffect(() => {
    if (reducedMotion) {
      progress.setValue(1);
      return;
    }
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [delay, duration, progress, reducedMotion]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [reducedMotion ? 0 : offsetY, 0],
  });

  return (
    <Animated.View style={[{ opacity: progress, transform: [{ translateY }] }, style]}>
      {children}
    </Animated.View>
  );
}

interface ScalePressableProps extends Omit<PressableProps, 'style'> {
  children: React.ReactNode;
  scaleTo?: number;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function ScalePressable({
  children,
  scaleTo = 0.97,
  haptic = false,
  disabled,
  onPressIn,
  onPressOut,
  onPress,
  style,
  ...rest
}: ScalePressableProps) {
  const reducedMotion = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));

  const animateTo = (target: number) => {
    if (reducedMotion) return;
    Animated.spring(scale, {
      toValue: target,
      tension: AppMotion.spring.tension,
      friction: AppMotion.spring.friction,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable
        disabled={disabled}
        onPressIn={(e) => {
          if (!disabled) animateTo(scaleTo);
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          animateTo(1);
          onPressOut?.(e);
        }}
        onPress={(e) => {
          if (haptic && !disabled) triggerTapHaptic('light');
          onPress?.(e);
        }}
        style={styles.pressInner}
        {...rest}>
        {children}
      </Pressable>
    </Animated.View>
  );
}

export function PulseBeacon({
  color,
  size = 8,
  active = true,
}: {
  color: string;
  size?: number;
  active?: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!active || reducedMotion) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1400,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse, reducedMotion]);

  const ringScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 2.2],
  });
  const ringOpacity = pulse.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [0.55, 0.15, 0],
  });

  return (
    <View style={[styles.beaconWrap, { width: size * 2, height: size * 2 }]}>
      {active && !reducedMotion ? (
        <Animated.View
          style={[
            styles.beaconRing,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: color,
              opacity: ringOpacity,
              transform: [{ scale: ringScale }],
            },
          ]}
        />
      ) : null}
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

export function BounceOnChange({
  triggerKey,
  children,
  style,
}: {
  triggerKey: string | number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const prevKeyRef = useRef(triggerKey);

  useEffect(() => {
    if (prevKeyRef.current === triggerKey) return;
    prevKeyRef.current = triggerKey;
    if (reducedMotion) return;

    const seq = Animated.sequence([
      Animated.timing(scale, {
        toValue: 1.12,
        duration: 110,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        tension: 260,
        friction: 14,
        useNativeDriver: true,
      }),
    ]);
    seq.start();
    return () => seq.stop();
  }, [reducedMotion, scale, triggerKey]);

  return <Animated.View style={[{ transform: [{ scale }] }, style]}>{children}</Animated.View>;
}

export function AnimatedProgressBar({
  progressPercent,
  trackColor,
  fillColor,
  height = 6,
}: {
  progressPercent: number;
  trackColor: string;
  fillColor: string;
  height?: number;
}) {
  const reducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, progressPercent));
  const [animWidth] = useState(() => new Animated.Value(clamped));

  useEffect(() => {
    if (reducedMotion) {
      animWidth.setValue(clamped);
      return;
    }
    const anim = Animated.timing(animWidth, {
      toValue: clamped,
      duration: AppMotion.slow,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [animWidth, clamped, reducedMotion]);

  const widthInterpolated = animWidth.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  return (
    <View style={[styles.progressTrack, { backgroundColor: trackColor, height }]}>
      <Animated.View
        style={[
          styles.progressFill,
          { backgroundColor: fillColor, width: widthInterpolated },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  pressInner: {
    width: '100%',
  },
  beaconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  beaconRing: {
    position: 'absolute',
  },
  progressTrack: {
    width: '100%',
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
});
