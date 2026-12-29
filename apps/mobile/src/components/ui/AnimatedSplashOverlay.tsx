import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { useReducedMotion } from '@/components/ui/Motion';
import { AppRadius, AppTypography } from '@/theme/tokens';

const CHEF_EMBLEM = require('../../../assets/images/chef-emblem.jpg');
const isTestEnv = typeof process !== 'undefined' && typeof process.env?.JEST_WORKER_ID === 'string';

interface AnimatedSplashOverlayProps {
  isReady: boolean;
  onFinish: () => void;
}

export function AnimatedSplashOverlay({ isReady, onFinish }: AnimatedSplashOverlayProps) {
  const reducedMotion = useReducedMotion();
  const [minHoldDone, setMinHoldDone] = useState(isTestEnv || reducedMotion);
  const effectiveMinHoldDone = minHoldDone || isTestEnv || reducedMotion;
  const hasExitedRef = useRef(false);

  // Entrance & choreography values
  const [logoScale] = useState(() => new Animated.Value(reducedMotion ? 1 : 0.62));
  const [logoRotate] = useState(() => new Animated.Value(reducedMotion ? 0 : 1));
  const [logoOpacity] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [textTranslateY] = useState(() => new Animated.Value(reducedMotion ? 0 : 20));
  const [textOpacity] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [underlineScaleX] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));

  // Continuous kinetic loops
  const [orbitProgress] = useState(() => new Animated.Value(0));
  const [innerArcProgress] = useState(() => new Animated.Value(0));
  const [breatheProgress] = useState(() => new Animated.Value(0));
  const [sparkProgress] = useState(() => new Animated.Value(0));

  // Progress & exit
  const [progressValue] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [overlayOpacity] = useState(() => new Animated.Value(1));
  const [overlayScale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (isTestEnv || reducedMotion) {
      return;
    }

    const entrance = Animated.parallel([
      Animated.spring(logoScale, {
        toValue: 1,
        tension: 140,
        friction: 11,
        useNativeDriver: true,
      }),
      Animated.spring(logoRotate, {
        toValue: 0,
        tension: 120,
        friction: 12,
        useNativeDriver: true,
      }),
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(textTranslateY, {
        toValue: 0,
        duration: 500,
        delay: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 460,
        delay: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(underlineScaleX, {
        toValue: 1,
        duration: 480,
        delay: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(progressValue, {
        toValue: 0.9,
        duration: 1900,
        delay: 180,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: false,
      }),
    ]);

    const orbitLoop = Animated.loop(
      Animated.timing(orbitProgress, {
        toValue: 1,
        duration: 12000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );

    const innerArcLoop = Animated.loop(
      Animated.timing(innerArcProgress, {
        toValue: 1,
        duration: 2800,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );

    const breatheLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breatheProgress, {
          toValue: 1,
          duration: 1300,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(breatheProgress, {
          toValue: 0,
          duration: 1300,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );

    const sparkLoop = Animated.loop(
      Animated.timing(sparkProgress, {
        toValue: 1,
        duration: 1800,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );

    entrance.start();
    orbitLoop.start();
    innerArcLoop.start();
    breatheLoop.start();
    sparkLoop.start();

    const holdTimer = setTimeout(() => {
      setMinHoldDone(true);
    }, 2200);

    return () => {
      clearTimeout(holdTimer);
      entrance.stop();
      orbitLoop.stop();
      innerArcLoop.stop();
      breatheLoop.stop();
      sparkLoop.stop();
    };
  }, [
    breatheProgress,
    innerArcProgress,
    logoOpacity,
    logoRotate,
    logoScale,
    orbitProgress,
    progressValue,
    reducedMotion,
    sparkProgress,
    textOpacity,
    textTranslateY,
    underlineScaleX,
  ]);

  useEffect(() => {
    if (!isReady || !effectiveMinHoldDone || hasExitedRef.current) return;
    hasExitedRef.current = true;

    if (isTestEnv || reducedMotion) {
      onFinish();
      return;
    }

    const exit = Animated.parallel([
      Animated.timing(progressValue, {
        toValue: 1,
        duration: 200,
        useNativeDriver: false,
      }),
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 420,
        delay: 140,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(overlayScale, {
        toValue: 1.05,
        duration: 420,
        delay: 140,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    exit.start(({ finished }) => {
      if (finished) onFinish();
    });

    const safetyTimeout = setTimeout(() => {
      onFinish();
    }, 700);

    return () => {
      clearTimeout(safetyTimeout);
      exit.stop();
    };
  }, [
    effectiveMinHoldDone,
    isReady,
    onFinish,
    overlayOpacity,
    overlayScale,
    progressValue,
    reducedMotion,
  ]);

  const logoTiltDeg = logoRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '-10deg'],
  });
  const orbitDeg = orbitProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const counterOrbitDeg = orbitProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '-360deg'],
  });
  const innerArcDeg = innerArcProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['360deg', '0deg'],
  });
  const haloBreathScale = breatheProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.12],
  });
  const sparkTranslateY = sparkProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [6, -34],
  });
  const sparkOpacity = sparkProgress.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0, 0.9, 0],
  });
  const sparkScale = sparkProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.5, 1.1, 0.3],
  });
  const progressWidth = progressValue.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <Animated.View
      pointerEvents="auto"
      style={[
        styles.overlay,
        {
          opacity: overlayOpacity,
          transform: [{ scale: overlayScale }],
        },
      ]}>
      <View style={styles.center}>
        {/* Kinetic Multi-Ring Culinary Emblem Stage */}
        <View style={styles.stage}>
          {/* Soft concentric ember glow halos (centered, zero harsh corner shapes) */}
          <Animated.View
            style={[
              styles.ambientGlowOuter,
              { transform: [{ scale: haloBreathScale }] },
            ]}
          />
          <View style={styles.ambientGlowInner} />

          {/* Rising animated ember sparks */}
          {!reducedMotion ? (
            <>
              <Animated.View
                style={[
                  styles.sparkDot,
                  {
                    left: 86,
                    top: 32,
                    opacity: sparkOpacity,
                    transform: [{ translateY: sparkTranslateY }, { scale: sparkScale }],
                  },
                ]}
              />
              <Animated.View
                style={[
                  styles.sparkDotSmall,
                  {
                    right: 84,
                    top: 38,
                    opacity: sparkOpacity,
                    transform: [{ translateY: sparkTranslateY }, { scale: sparkScale }],
                  },
                ]}
              />
            </>
          ) : null}

          {/* Outer Orbiting Ring with 4 counter-rotating culinary icons */}
          <Animated.View
            style={[
              styles.orbitRing,
              { transform: [{ rotate: orbitDeg }] },
            ]}>
            <Animated.View
              style={[
                styles.orbitBadge,
                styles.orbitTop,
                { transform: [{ rotate: counterOrbitDeg }] },
              ]}>
              <Ionicons name="flame" size={14} color="#FB923C" />
            </Animated.View>
            <Animated.View
              style={[
                styles.orbitBadge,
                styles.orbitRight,
                { transform: [{ rotate: counterOrbitDeg }] },
              ]}>
              <Ionicons name="pizza" size={14} color="#FDBA74" />
            </Animated.View>
            <Animated.View
              style={[
                styles.orbitBadge,
                styles.orbitBottom,
                { transform: [{ rotate: counterOrbitDeg }] },
              ]}>
              <Ionicons name="cafe" size={14} color="#FDBA74" />
            </Animated.View>
            <Animated.View
              style={[
                styles.orbitBadge,
                styles.orbitLeft,
                { transform: [{ rotate: counterOrbitDeg }] },
              ]}>
              <Ionicons name="bicycle" size={14} color="#FB923C" />
            </Animated.View>
          </Animated.View>

          {/* Counter-rotating ember energy arc */}
          <Animated.View
            style={[
              styles.innerArcRing,
              { transform: [{ rotate: innerArcDeg }] },
            ]}
          />

          {/* Centerpiece Chef Warriors Gold-and-Ember Crest */}
          <Animated.View
            style={[
              styles.emblemFrame,
              {
                opacity: logoOpacity,
                transform: [{ scale: logoScale }, { rotate: logoTiltDeg }],
              },
            ]}>
            <Image
              source={CHEF_EMBLEM}
              style={styles.emblemImage}
              contentFit="cover"
              accessibilityLabel="Chef Warriors emblem"
            />
          </Animated.View>
        </View>

        {/* Staggered Editorial Wordmark Reveal */}
        <Animated.View
          style={[
            styles.copyBlock,
            {
              opacity: textOpacity,
              transform: [{ translateY: textTranslateY }],
            },
          ]}>
          <Text style={styles.brandTitle}>Chef Warriors</Text>

          <Animated.View
            style={[
              styles.accentUnderline,
              { transform: [{ scaleX: underlineScaleX }] },
            ]}
          />

          <Text style={styles.brandSub}>Hot. Fresh. Delivered Fast.</Text>
        </Animated.View>
      </View>

      {/* Bottom Progress + Company Attribution */}
      <View style={styles.bottomSection}>
        <View style={styles.bottomLoader}>
          <View style={styles.progressTrack}>
            <Animated.View style={[styles.progressFill, { width: progressWidth }]} />
          </View>
        </View>

        <Animated.View
          style={[
            styles.poweredByWrap,
            {
              opacity: textOpacity,
              transform: [{ translateY: textTranslateY }],
            },
          ]}>
          <Text style={styles.poweredByLabel}>POWERED BY</Text>
          <View style={styles.companyRow}>
            <Ionicons name="flash" size={12} color="#FB923C" />
            <Text style={styles.companyName}>TechGiqNova</Text>
          </View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
    backgroundColor: '#1A1412',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 28,
    paddingVertical: 52,
    overflow: 'hidden',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 26,
  },
  stage: {
    width: 224,
    height: 224,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ambientGlowOuter: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(232, 93, 4, 0.08)',
  },
  ambientGlowInner: {
    position: 'absolute',
    width: 152,
    height: 152,
    borderRadius: 76,
    backgroundColor: 'rgba(232, 93, 4, 0.08)',
  },
  sparkDot: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FB923C',
  },
  sparkDotSmall: {
    position: 'absolute',
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FDBA74',
  },
  orbitRing: {
    position: 'absolute',
    width: 204,
    height: 204,
    borderRadius: 102,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(253, 186, 116, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbitBadge: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#261D19',
    borderWidth: 1,
    borderColor: 'rgba(251, 146, 60, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbitTop: { top: -15 },
  orbitRight: { right: -15 },
  orbitBottom: { bottom: -15 },
  orbitLeft: { left: -15 },
  innerArcRing: {
    position: 'absolute',
    width: 156,
    height: 156,
    borderRadius: 78,
    borderWidth: 2,
    borderTopColor: '#FB923C',
    borderRightColor: 'rgba(251, 146, 60, 0.35)',
    borderBottomColor: 'transparent',
    borderLeftColor: 'transparent',
  },
  emblemFrame: {
    width: 128,
    height: 128,
    borderRadius: 64,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(253, 186, 116, 0.3)',
    backgroundColor: '#1A1412',
  },
  emblemImage: {
    width: '100%',
    height: '100%',
  },
  copyBlock: {
    alignItems: 'center',
    gap: 8,
  },
  brandTitle: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.7,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  accentUnderline: {
    width: 72,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#F97316',
    marginVertical: 2,
  },
  brandSub: {
    ...AppTypography.bodySmall,
    color: 'rgba(255, 255, 255, 0.72)',
    textAlign: 'center',
  },
  bottomSection: {
    width: '100%',
    alignItems: 'center',
    gap: 18,
  },
  bottomLoader: {
    width: '100%',
    maxWidth: 220,
    alignItems: 'center',
  },
  progressTrack: {
    width: '100%',
    height: 4,
    borderRadius: AppRadius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: AppRadius.pill,
    backgroundColor: '#F97316',
  },
  poweredByWrap: {
    alignItems: 'center',
    gap: 3,
  },
  poweredByLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: 'rgba(255, 255, 255, 0.42)',
  },
  companyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  companyName: {
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: 'rgba(255, 255, 255, 0.88)',
  },
});
