import React, { useEffect, useId, useRef } from 'react';
import { Animated, Easing, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

export type ProfileFrameSlug = 'water-flow' | 'fire-flow' | 'horror' | 'spooky' | 'snowfall' | 'shadow-cat' | 'puppy-ears';

const FLAME_PATHS = [
  'M51 0 C46 14 65 24 61 42 C58 55 73 66 65 84 C61 96 52 102 44 96 C30 87 31 72 36 57 C41 42 29 30 38 15 C42 7 47 3 51 0Z',
  'M43 0 C57 13 49 26 61 40 C73 54 69 69 61 85 C56 96 48 102 40 95 C25 86 25 72 33 57 C42 41 30 22 43 0Z',
  'M57 0 C60 17 77 28 68 49 C62 63 72 76 58 91 C51 101 39 97 33 86 C22 68 40 52 38 37 C36 22 49 9 57 0Z',
  'M49 0 C39 17 60 29 53 45 C47 59 66 69 59 87 C55 99 43 101 36 91 C25 77 39 65 34 52 C29 39 38 17 49 0Z',
];
const FLAME_CORE_PATHS = [
  'M51 48 C62 63 62 78 54 91 C48 98 38 90 39 79 C40 67 47 57 51 48Z',
  'M47 46 C58 61 62 77 53 91 C47 98 37 89 38 78 C39 65 43 55 47 46Z',
  'M55 47 C64 62 62 77 53 91 C46 98 37 89 39 77 C41 64 50 56 55 47Z',
];

function WaterDroplet({ size, index, count }: { size: number; index: number; count: number }) {
  const flow = useRef(new Animated.Value(0)).current;
  const angle = (index / count) * Math.PI * 2 + 0.22;
  const angleDegrees = (angle * 180) / Math.PI;
  const radius = size * 0.445;
  const dropWidth = Math.max(4.5, size * (index % 3 === 0 ? 0.082 : 0.064));
  const dropHeight = dropWidth * 1.48;
  const left = size / 2 + Math.sin(angle) * radius - dropWidth / 2;
  const top = size / 2 - Math.cos(angle) * radius - dropHeight / 2;
  const gradientId = 'lumo-water-drop-' + useId().replace(/[^a-zA-Z0-9]/g, '');

  useEffect(() => {
    const duration = 920 + (index % 4) * 210;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.delay((index * 127) % 540),
        Animated.timing(flow, {
          toValue: 1,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(flow, {
          toValue: 0,
          duration: Math.round(duration * 0.72),
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    animation.start();
    return () => animation.stop();
  }, [flow, index]);

  const opacity = flow.interpolate({ inputRange: [0, 1], outputRange: [0.42, 1] });
  const translateY = flow.interpolate({ inputRange: [0, 1], outputRange: [2.2, -2.6] });
  const scale = flow.interpolate({ inputRange: [0, 1], outputRange: [0.78, 1.16] });

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left,
        top,
        width: dropWidth,
        height: dropHeight,
        opacity,
        transform: [
          { rotate: angleDegrees + 'deg' },
          { translateY },
          { scale },
        ],
      }}
    >
      <Svg width={dropWidth} height={dropHeight} viewBox="0 0 100 148">
        <Defs>
          <LinearGradient id={gradientId} x1="24%" y1="100%" x2="76%" y2="0%">
            <Stop offset="0%" stopColor="#126EAA" />
            <Stop offset="34%" stopColor="#36B9E5" />
            <Stop offset="72%" stopColor="#BDFBFF" />
            <Stop offset="100%" stopColor="#F5FFFF" />
          </LinearGradient>
        </Defs>
        <Path
          d="M50 3 C39 24 12 55 12 85 C12 119 29 143 50 145 C72 143 88 119 88 85 C88 55 61 24 50 3Z"
          fill={'url(#' + gradientId + ')'}
          stroke="#D9FFFF"
          strokeWidth="3"
          strokeOpacity="0.62"
        />
        <Path
          d="M47 25 C36 47 27 64 27 84"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="6"
          strokeLinecap="round"
          opacity="0.72"
        />
        <Path
          d="M23 105 C27 121 36 131 47 134"
          fill="none"
          stroke="#E8FFFF"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.48"
        />
      </Svg>
    </Animated.View>
  );
}

function SnowCrystal({ size, index, count }: { size: number; index: number; count: number }) {
  const drift = useRef(new Animated.Value(0)).current;
  const angle = (index / count) * Math.PI * 2 + 0.12;
  const angleDegrees = (angle * 180) / Math.PI;
  const radius = size * (index % 3 === 0 ? 0.445 : 0.414);
  const crystalSize = Math.max(4.5, size * (index % 3 === 0 ? 0.082 : 0.061));
  const left = size / 2 + Math.sin(angle) * radius - crystalSize / 2;
  const top = size / 2 - Math.cos(angle) * radius - crystalSize / 2;

  useEffect(() => {
    const duration = 1480 + (index % 5) * 240;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.delay((index * 173) % 880),
        Animated.timing(drift, {
          toValue: 1,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: Math.round(duration * 0.84),
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    animation.start();
    return () => animation.stop();
  }, [drift, index]);

  const opacity = drift.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] });
  const translateY = drift.interpolate({ inputRange: [0, 1], outputRange: [3.2, -3.8] });
  const scale = drift.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1.18] });
  const rotate = drift.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left,
        top,
        width: crystalSize,
        height: crystalSize,
        opacity,
        transform: [
          { rotate: angleDegrees + 'deg' },
          { rotate },
          { translateY },
          { scale },
        ],
      }}
    >
      <Svg width={crystalSize} height={crystalSize} viewBox="0 0 100 100">
        <Path
          d="M50 5 L50 95 M5 50 L95 50 M18 18 L82 82 M82 18 L18 82"
          fill="none"
          stroke="#EAFBFF"
          strokeWidth="8"
          strokeLinecap="round"
          opacity="0.92"
        />
        <Path
          d="M50 5 L42 18 M50 5 L58 18 M50 95 L42 82 M50 95 L58 82 M5 50 L18 42 M5 50 L18 58 M95 50 L82 42 M95 50 L82 58"
          fill="none"
          stroke="#A7E7F5"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <Circle cx="50" cy="50" r="9" fill="#FFFFFF" />
      </Svg>
    </Animated.View>
  );
}

function FlameTongue({ size, index }: { size: number; index: number }) {
  const flicker = useRef(new Animated.Value(0)).current;
  const angle = (index / 12) * Math.PI * 2;
  const widthProfile = [0.78, 1.04, 0.9, 1.18, 0.84, 1.12];
  const heightProfile = [0.92, 1.16, 0.82, 1.28, 1.04, 0.9];
  const flameWidth = Math.max(7, size * 0.17 * widthProfile[index % widthProfile.length]);
  const flameHeight = Math.max(12, size * 0.235 * heightProfile[index % heightProfile.length]);

  // Every flame is anchored to the outer rim and grows vertically upward.
  const baseRadius = size * 0.397;
  const baseX = size / 2 + Math.sin(angle) * baseRadius;
  const baseY = size / 2 - Math.cos(angle) * baseRadius;
  const left = baseX - flameWidth / 2;
  const top = baseY - flameHeight;
  const gradientId = 'lumo-fire-' + useId().replace(/[^a-zA-Z0-9]/g, '');

  useEffect(() => {
    const duration = 270 + (index % 5) * 48;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.delay((index * 59) % 190),
        Animated.timing(flicker, {
          toValue: 1,
          duration,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(flicker, {
          toValue: 0,
          duration: Math.round(duration * 0.68),
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );

    animation.start();
    return () => animation.stop();
  }, [flicker, index]);

  const scaleY = flicker.interpolate({ inputRange: [0, 1], outputRange: [0.78, 1.38] });
  const scaleX = flicker.interpolate({ inputRange: [0, 1], outputRange: [1.12, 0.76] });
  const opacity = flicker.interpolate({ inputRange: [0, 1], outputRange: [0.84, 1] });
  const rise = flicker.interpolate({ inputRange: [0, 1], outputRange: [1.5, -2.8] });
  const swayX = flicker.interpolate({
    inputRange: [0, 1],
    outputRange: index % 2 === 0 ? [-2.2, 2.2] : [2.2, -2.2],
  });
  const tilt = flicker.interpolate({
    inputRange: [0, 1],
    outputRange: index % 2 === 0 ? ['-7deg', '7deg'] : ['7deg', '-7deg'],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left,
        top,
        width: flameWidth,
        height: flameHeight,
        opacity,
        transform: [
          { translateX: swayX },
          { rotate: tilt },
          { translateY: rise },
          { scaleX },
          { scaleY },
        ],
      }}
    >
      <Svg width={flameWidth} height={flameHeight} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={gradientId} x1="50%" y1="100%" x2="50%" y2="0%">
            <Stop offset="0%" stopColor="#75120F" />
            <Stop offset="23%" stopColor="#C92319" />
            <Stop offset="51%" stopColor="#F6531C" />
            <Stop offset="78%" stopColor="#FFB23E" />
            <Stop offset="100%" stopColor="#FFF3C7" />
          </LinearGradient>
        </Defs>
        <Path
          d={FLAME_PATHS[index % FLAME_PATHS.length]}
          fill={'url(#' + gradientId + ')'}
          stroke="#FF9A37"
          strokeOpacity="0.26"
          strokeWidth="2"
        />
        <Path
          d={FLAME_CORE_PATHS[index % FLAME_CORE_PATHS.length]}
          fill="#FFD36A"
          opacity="0.88"
        />
        <Path
          d="M50 70 C55 79 55 87 50 94 C45 88 45 80 50 70Z"
          fill="#FFF6D5"
          opacity="0.92"
        />
      </Svg>
    </Animated.View>
  );
}

function FireEmber({
  size,
  index,
  count,
}: {
  size: number;
  index: number;
  count: number;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const angle = (index / count) * Math.PI * 2 + 0.14;
  const radius = size * 0.455;
  const emberSize = Math.max(1.6, size * (index % 3 === 0 ? 0.027 : 0.019));
  const left = size / 2 + Math.sin(angle) * radius - emberSize / 2;
  const top = size / 2 - Math.cos(angle) * radius - emberSize / 2;
  const travel = size * (0.11 + (index % 3) * 0.025);
  const color = index % 3 === 0 ? '#FFF0B3' : index % 3 === 1 ? '#FFB34A' : '#FF6A2A';

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.delay((index * 137) % 720),
        Animated.timing(progress, {
          toValue: 1,
          duration: 760 + (index % 4) * 155,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(progress, {
          toValue: 0,
          duration: 1,
          useNativeDriver: true,
        }),
      ]),
    );

    animation.start();
    return () => animation.stop();
  }, [index, progress]);

  const opacity = progress.interpolate({
    inputRange: [0, 0.14, 0.72, 1],
    outputRange: [0, 0.96, 0.5, 0],
  });
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [0, -travel] });
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, index % 2 === 0 ? -3.5 : 3.5],
  });
  const scale = progress.interpolate({ inputRange: [0, 0.34, 1], outputRange: [0.5, 1.15, 0.18] });

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left,
        top,
        width: emberSize,
        height: emberSize * 2.1,
        borderRadius: emberSize,
        backgroundColor: color,
        opacity,
        transform: [{ translateX }, { translateY }, { scale }],
      }}
    />
  );
}

function HorrorRift({ size, index, count }: { size: number; index: number; count: number }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const angle = (index / count) * Math.PI * 2;
  const angleDegrees = (angle * 180) / Math.PI;
  const radius = size * 0.417;
  const riftWidth = Math.max(6, size * 0.105);
  const riftHeight = Math.max(15, size * 0.225);
  const left = size / 2 + Math.sin(angle) * radius - riftWidth / 2;
  const top = size / 2 - Math.cos(angle) * radius - riftHeight / 2;
  const gradientId = 'lumo-horror-rift-' + useId().replace(/[^a-zA-Z0-9]/g, '');

  useEffect(() => {
    const duration = 510 + (index % 4) * 125;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.delay((index * 97) % 340),
        Animated.timing(pulse, {
          toValue: 1,
          duration,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: Math.round(duration * 0.76),
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );

    animation.start();
    return () => animation.stop();
  }, [index, pulse]);

  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.24, 1] });
  const scaleY = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1.28] });
  const scaleX = pulse.interpolate({ inputRange: [0, 1], outputRange: [1.08, 0.82] });
  const tilt = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: index % 2 === 0 ? ['-4deg', '4deg'] : ['4deg', '-4deg'],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left,
        top,
        width: riftWidth,
        height: riftHeight,
        opacity,
        transform: [
          { rotate: angleDegrees + 'deg' },
          { rotate: tilt },
          { scaleX },
          { scaleY },
        ],
      }}
    >
      <Svg width={riftWidth} height={riftHeight} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={gradientId} x1="50%" y1="100%" x2="50%" y2="0%">
            <Stop offset="0%" stopColor="#2A050B" />
            <Stop offset="35%" stopColor="#8F1028" />
            <Stop offset="72%" stopColor="#F04455" />
            <Stop offset="100%" stopColor="#FFB1B8" />
          </LinearGradient>
        </Defs>
        <Path
          d="M50 0 L62 23 L44 37 L66 52 L43 68 L55 82 L50 100 L35 79 L49 64 L29 48 L51 34 L37 19Z"
          fill={'url(#' + gradientId + ')'}
          stroke="#FF6372"
          strokeWidth="3"
          strokeLinejoin="round"
          opacity="0.96"
        />
        <Path
          d="M51 15 L44 37 L55 48 L43 68"
          fill="none"
          stroke="#FFE0E3"
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.78"
        />
      </Svg>
    </Animated.View>
  );
}

function SpookyWisp({ size, index, count }: { size: number; index: number; count: number }) {
  const drift = useRef(new Animated.Value(0)).current;
  const angle = (index / count) * Math.PI * 2;
  const angleDegrees = (angle * 180) / Math.PI;
  const radius = size * 0.416;
  const wispWidth = Math.max(8, size * 0.135);
  const wispHeight = Math.max(15, size * 0.235);
  const left = size / 2 + Math.sin(angle) * radius - wispWidth / 2;
  const top = size / 2 - Math.cos(angle) * radius - wispHeight / 2;
  const gradientId = 'lumo-spooky-wisp-' + useId().replace(/[^a-zA-Z0-9]/g, '');

  useEffect(() => {
    const duration = 1280 + (index % 4) * 190;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.delay((index * 163) % 620),
        Animated.timing(drift, {
          toValue: 1,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: Math.round(duration * 0.9),
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    animation.start();
    return () => animation.stop();
  }, [drift, index]);

  const opacity = drift.interpolate({ inputRange: [0, 1], outputRange: [0.2, 0.92] });
  const translateY = drift.interpolate({ inputRange: [0, 1], outputRange: [4, -4.5] });
  const scaleX = drift.interpolate({ inputRange: [0, 1], outputRange: [0.78, 1.18] });
  const scaleY = drift.interpolate({ inputRange: [0, 1], outputRange: [1.12, 0.86] });
  const tilt = drift.interpolate({
    inputRange: [0, 1],
    outputRange: index % 2 === 0 ? ['-8deg', '8deg'] : ['8deg', '-8deg'],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left,
        top,
        width: wispWidth,
        height: wispHeight,
        opacity,
        transform: [
          { rotate: angleDegrees + 'deg' },
          { rotate: tilt },
          { translateY },
          { scaleX },
          { scaleY },
        ],
      }}
    >
      <Svg width={wispWidth} height={wispHeight} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={gradientId} x1="50%" y1="100%" x2="50%" y2="0%">
            <Stop offset="0%" stopColor="#15332F" />
            <Stop offset="32%" stopColor="#3D9B89" />
            <Stop offset="70%" stopColor="#A5F3DF" />
            <Stop offset="100%" stopColor="#F0FFF9" />
          </LinearGradient>
        </Defs>
        <Path
          d="M50 100 C33 85 59 72 45 56 C32 40 49 20 57 0 C61 23 82 33 71 54 C63 69 80 82 63 96 C59 100 54 102 50 100Z"
          fill={'url(#' + gradientId + ')'}
          stroke="#B9F9E8"
          strokeWidth="2.5"
          strokeLinejoin="round"
          opacity="0.92"
        />
        <Path
          d="M52 86 C42 72 59 63 53 50 C49 41 55 27 57 17"
          fill="none"
          stroke="#F4FFFB"
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.8"
        />
      </Svg>
    </Animated.View>
  );
}

function PuppyEar({ side, size }: { side: 'left' | 'right'; size: number }) {
  const wiggle = useRef(new Animated.Value(0)).current;
  const isUpright = side === 'left';
  const furGradientId = 'lumo-puppy-ear-' + useId().replace(/[^a-zA-Z0-9]/g, '');

  useEffect(() => {
    const motion = Animated.sequence([
      Animated.timing(wiggle, {
        toValue: 1,
        duration: 230,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(wiggle, {
        toValue: 0,
        duration: 280,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.delay(19490),
    ]);
    const animation = Animated.sequence([
      Animated.delay(isUpright ? 10000 : 20000),
      Animated.loop(motion),
    ]);

    animation.start();
    return () => animation.stop();
  }, [isUpright, wiggle]);

  const rotate = wiggle.interpolate({
    inputRange: [0, 1],
    outputRange: isUpright ? ['-2deg', '-8deg'] : ['3deg', '15deg'],
  });
  const lift = wiggle.interpolate({
    inputRange: [0, 1],
    outputRange: [0, isUpright ? -1 : -2],
  });
  const earWidth = size * (isUpright ? 0.27 : 0.32);
  const earHeight = size * 0.43;

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: -size * 0.205,
        left: isUpright ? size * 0.135 : undefined,
        right: isUpright ? undefined : size * 0.095,
        width: earWidth,
        height: earHeight,
        zIndex: 0,
        elevation: 0,
        transform: [{ translateY: lift }, { rotate }],
      }}
    >
      <Svg width={earWidth} height={earHeight} viewBox="0 0 100 125">
        <Defs>
          <LinearGradient id={furGradientId} x1="22%" y1="0%" x2="76%" y2="100%">
            <Stop offset="0%" stopColor="#24160F" />
            <Stop offset="48%" stopColor="#63432F" />
            <Stop offset="100%" stopColor="#2B1A12" />
          </LinearGradient>
        </Defs>
        {isUpright ? (
          <>
            {/* One alert, naturally tapered ear with a soft rounded tip. */}
            <Path
              d="M49 5 C68 16 79 41 76 66 C73 88 62 108 53 120 C50 124 47 121 44 117 C31 99 22 79 22 59 C21 35 31 15 49 5Z"
              fill={'url(#' + furGradientId + ')'}
              stroke="#38251A"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <Path
              d="M49 17 C63 28 70 47 67 67 C65 83 58 100 51 110 C43 97 34 80 32 62 C30 43 36 26 49 17Z"
              fill="#A56B50"
              opacity="0.94"
            />
            <Path
              d="M46 25 C39 42 39 61 45 78"
              fill="none"
              stroke="#D0A084"
              strokeWidth="2.5"
              strokeLinecap="round"
              opacity="0.62"
            />
            <Path
              d="M28 67 C31 84 39 103 47 114 M35 88 L40 95 M41 101 L45 107 M59 101 L63 92"
              fill="none"
              stroke="#B48768"
              strokeWidth="1.7"
              strokeLinecap="round"
              opacity="0.48"
            />
          </>
        ) : (
          <>
            {/* The other ear folds over and hangs down in a soft, rounded flap. */}
            <Path
              d="M18 9 C38 0 64 6 79 21 C95 37 96 59 87 80 C81 98 67 116 51 120 C39 123 28 115 25 102 C21 87 32 72 30 55 C28 36 10 21 18 9Z"
              fill={'url(#' + furGradientId + ')'}
              stroke="#38251A"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <Path
              d="M27 19 C43 11 61 17 72 29 C84 43 86 60 78 78 C71 95 59 109 49 110 C40 110 34 101 33 91 C31 77 40 66 38 51 C36 37 22 27 27 19Z"
              fill="#A56B50"
              opacity="0.94"
            />
            <Path
              d="M34 27 C47 20 61 27 69 39 C77 51 76 66 70 79"
              fill="none"
              stroke="#D0A084"
              strokeWidth="2.5"
              strokeLinecap="round"
              opacity="0.62"
            />
            <Path
              d="M31 77 C34 94 42 108 52 114 M39 94 L44 101 M48 105 L54 110 M63 99 L68 90"
              fill="none"
              stroke="#B48768"
              strokeWidth="1.7"
              strokeLinecap="round"
              opacity="0.48"
            />
            <Path
              d="M50 111 C61 112 72 101 78 87"
              fill="none"
              stroke="#21140F"
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.56"
            />
          </>
        )}
      </Svg>
    </Animated.View>
  );
}

export function ProfileCosmeticFrame({
  slug,
  size,
  children,
  style,
}: {
  slug: ProfileFrameSlug;
  size: number;
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const rotation = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const gradientPrefix = 'lumo-frame-' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const waterGradientId = gradientPrefix + '-water';
  const fireGradientId = gradientPrefix + '-fire';
  const horrorGradientId = gradientPrefix + '-horror';
  const spookyGradientId = gradientPrefix + '-spooky';
  const snowfallGradientId = gradientPrefix + '-snowfall';
  const shadowCatGradientId = gradientPrefix + '-shadow-cat';
  const innerSize = Math.max(20, size - 16);

  useEffect(() => {
    const flow = slug === 'water-flow'
      ? Animated.loop(
          Animated.timing(rotation, {
            toValue: 1,
            duration: 5600,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
        )
      : null;
    const glowDuration = slug === 'fire-flow' ? 560 : slug === 'horror' ? 1120 : slug === 'spooky' ? 1480 : slug === 'snowfall' ? 1680 : slug === 'shadow-cat' ? 2140 : 780;
    const breathing = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: glowDuration, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: glowDuration, useNativeDriver: true }),
      ]),
    );

    flow?.start();
    breathing.start();
    if (slug === 'fire-flow') rotation.setValue(0);

    return () => {
      flow?.stop();
      breathing.stop();
    };
  }, [pulse, rotation, slug]);

  const rotate = rotation.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const glowOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: slug === 'fire-flow' ? [0.72, 1] : slug === 'horror' ? [0.58, 0.94] : slug === 'spooky' ? [0.24, 0.92] : slug === 'snowfall' ? [0.34, 0.9] : slug === 'shadow-cat' ? [0.48, 0.84] : [0.48, 0.95],
  });
  const glowScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: slug === 'fire-flow' ? [0.99, 1.025] : slug === 'horror' ? [0.995, 1.018] : slug === 'spooky' ? [0.99, 1.022] : slug === 'snowfall' ? [0.992, 1.018] : slug === 'shadow-cat' ? [0.994, 1.012] : [0.985, 1.035],
  });

  return (
    <View style={[styles.shell, { width: size, height: size }, style]}>
      {slug === 'water-flow' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.effectLayer,
            {
              opacity: glowOpacity,
              transform: [{ rotate }, { scale: glowScale }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Defs>
              <LinearGradient id={waterGradientId} x1="0%" y1="100%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor="#07527F" />
                <Stop offset="24%" stopColor="#168FC1" />
                <Stop offset="48%" stopColor="#63D5E8" />
                <Stop offset="72%" stopColor="#E3FFFF" />
                <Stop offset="88%" stopColor="#7AE4EF" />
                <Stop offset="100%" stopColor="#126EA6" />
              </LinearGradient>
            </Defs>
            <Circle cx="50" cy="50" r="44" fill="none" stroke="#062C49" strokeWidth="9" opacity="0.62" />
            <Circle
              cx="50"
              cy="50"
              r="44"
              fill="none"
              stroke={'url(#' + waterGradientId + ')'}
              strokeWidth="5.8"
              strokeLinecap="round"
              strokeDasharray="142 9 70 12"
            />
            <Circle
              cx="50"
              cy="50"
              r="39.5"
              fill="none"
              stroke="#BDFBFF"
              strokeWidth="1.35"
              strokeDasharray="2 6"
              opacity="0.85"
            />
            <Path
              d="M14 38 C18 25 29 16 42 13"
              fill="none"
              stroke="#D9FFFF"
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.95"
            />
            <Path
              d="M58 87 C72 83 82 73 86 60"
              fill="none"
              stroke="#38BCE2"
              strokeWidth="4"
              strokeLinecap="round"
              opacity="0.9"
            />
            {[0, 1, 2, 3].map((index) => (
              <Circle
                key={index}
                cx={index % 2 === 0 ? 16 + index * 3 : 80 - index * 3}
                cy={index < 2 ? 25 + index * 5 : 70 + index * 3}
                r="2.2"
                fill="#D7FFFF"
                opacity="0.9"
              />
            ))}
          </Svg>
        </Animated.View>
      ) : slug === 'fire-flow' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.fireAura,
            {
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Circle cx="50" cy="50" r="47" fill="none" stroke="#E6421F" strokeWidth="5" opacity="0.14" />
            <Circle cx="50" cy="50" r="44" fill="none" stroke="#FF8D35" strokeWidth="2.5" opacity="0.24" />
          </Svg>
        </Animated.View>
      ) : slug === 'horror' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.horrorAura,
            {
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Circle cx="50" cy="50" r="48" fill="none" stroke="#B81735" strokeWidth="8" opacity="0.11" />
            <Circle cx="50" cy="50" r="44.5" fill="none" stroke="#4A0714" strokeWidth="3.2" opacity="0.88" />
            <Circle cx="50" cy="50" r="42" fill="none" stroke="#EF4057" strokeWidth="1" strokeDasharray="2 7 1 5" opacity="0.82" />
            <Path d="M13 36 C18 23 28 16 40 13" fill="none" stroke="#FF6B7C" strokeWidth="1.6" strokeLinecap="round" opacity="0.74" />
            <Path d="M87 64 C82 77 72 84 60 87" fill="none" stroke="#A91832" strokeWidth="1.8" strokeLinecap="round" opacity="0.86" />
            <Circle cx="50" cy="4.8" r="1.5" fill="#FFB4BC" />
            <Circle cx="95.2" cy="50" r="1.3" fill="#FF546D" />
            <Circle cx="50" cy="95.2" r="1.3" fill="#FF546D" />
            <Circle cx="4.8" cy="50" r="1.5" fill="#FFB4BC" />
          </Svg>
        </Animated.View>
      ) : slug === 'spooky' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.spookyAura,
            {
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Circle cx="50" cy="50" r="48" fill="none" stroke="#72CDB7" strokeWidth="8" opacity="0.09" />
            <Circle cx="50" cy="50" r="44.5" fill="none" stroke="#173F38" strokeWidth="3.2" opacity="0.9" />
            <Circle cx="50" cy="50" r="42" fill="none" stroke="#8CE9D2" strokeWidth="1" strokeDasharray="2 8 1 5" opacity="0.7" />
            <Path d="M13 36 C18 23 28 16 40 13" fill="none" stroke="#D5FFF3" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
            <Path d="M87 64 C82 77 72 84 60 87" fill="none" stroke="#55BDA8" strokeWidth="1.8" strokeLinecap="round" opacity="0.82" />
            <Circle cx="50" cy="4.8" r="1.5" fill="#E5FFF8" />
            <Circle cx="95.2" cy="50" r="1.3" fill="#9AF1DA" />
            <Circle cx="50" cy="95.2" r="1.3" fill="#9AF1DA" />
            <Circle cx="4.8" cy="50" r="1.5" fill="#E5FFF8" />
          </Svg>
        </Animated.View>
      ) : slug === 'shadow-cat' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.shadowCatAura,
            {
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Defs>
              <LinearGradient id={shadowCatGradientId + '-aura'} x1="0%" y1="100%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor="#52653C" />
                <Stop offset="42%" stopColor="#A6BF70" />
                <Stop offset="72%" stopColor="#E8F7C7" />
                <Stop offset="100%" stopColor="#78994D" />
              </LinearGradient>
            </Defs>
            <Circle cx="50" cy="50" r="48" fill="none" stroke="#D8FF72" strokeWidth="8" opacity="0.055" />
            <Circle cx="50" cy="50" r="44.5" fill="none" stroke="#35432A" strokeWidth="3.1" opacity="0.9" />
            <Circle cx="50" cy="50" r="42" fill="none" stroke={'url(#' + shadowCatGradientId + '-aura)'} strokeWidth="1.2" strokeDasharray="2 8 1 6" opacity="0.88" />
            <Path d="M13 36 C18 23 28 16 40 13 M87 64 C82 77 72 84 60 87" fill="none" stroke="#D8FF72" strokeWidth="1.25" strokeLinecap="round" opacity="0.58" />
            <Path d="M71 90 C82 94 91 88 88 80" fill="none" stroke="#94AE64" strokeWidth="1.1" strokeLinecap="round" opacity="0.72" />
          </Svg>
        </Animated.View>
      ) : (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.snowfallAura,
            {
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Defs>
              <LinearGradient id={snowfallGradientId + '-aura'} x1="0%" y1="100%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor="#547F9B" />
                <Stop offset="35%" stopColor="#B6D9E8" />
                <Stop offset="68%" stopColor="#F4FDFF" />
                <Stop offset="100%" stopColor="#82C5DE" />
              </LinearGradient>
            </Defs>
            <Circle cx="50" cy="50" r="48" fill="none" stroke="#A7D7E9" strokeWidth="8" opacity="0.09" />
            <Circle cx="50" cy="50" r="44.5" fill="none" stroke="#456B83" strokeWidth="3.1" opacity="0.88" />
            <Circle cx="50" cy="50" r="42" fill="none" stroke={'url(#' + snowfallGradientId + '-aura)'} strokeWidth="1.35" strokeDasharray="2 7 1 5" opacity="0.92" />
            <Path d="M13 36 C18 23 28 16 40 13" fill="none" stroke="#F4FCFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.86" />
            <Path d="M87 64 C82 77 72 84 60 87" fill="none" stroke="#9FD6E9" strokeWidth="1.8" strokeLinecap="round" opacity="0.86" />
            <Circle cx="50" cy="4.8" r="1.5" fill="#FFFFFF" />
            <Circle cx="95.2" cy="50" r="1.3" fill="#D9F5FF" />
            <Circle cx="50" cy="95.2" r="1.3" fill="#D9F5FF" />
            <Circle cx="4.8" cy="50" r="1.5" fill="#FFFFFF" />
          </Svg>
        </Animated.View>
      )}

      {slug === 'puppy-ears' ? (
        <>
          <PuppyEar side="left" size={size} />
          <PuppyEar side="right" size={size} />
        </>
      ) : null}

      <View
        style={[
          styles.content,
          {
            width: innerSize,
            height: innerSize,
            borderRadius: innerSize / 2,
            zIndex: 1,
            elevation: 1,
            backgroundColor: slug === 'water-flow' ? '#092631' : slug === 'fire-flow' ? '#2A120C' : slug === 'horror' ? '#16080D' : slug === 'spooky' ? '#071A17' : slug === 'snowfall' ? '#0A1722' : '#080E09',
          },
        ]}
      >
        {children}
      </View>

      {slug === 'water-flow' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.waterFront,
            {
              opacity: glowOpacity,
              transform: [{ rotate }, { scale: glowScale }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Defs>
              <LinearGradient id={waterGradientId + '-front'} x1="0%" y1="100%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor="#07527F" />
                <Stop offset="24%" stopColor="#168FC1" />
                <Stop offset="48%" stopColor="#63D5E8" />
                <Stop offset="72%" stopColor="#F0FFFF" />
                <Stop offset="100%" stopColor="#2B9FCB" />
              </LinearGradient>
            </Defs>
            {/* Fast liquid highlights sit over the avatar, hugging only the rim. */}
            <Path d="M8.8 40.5 C13.5 23.5 27.8 10.7 44.8 8.6" fill="none" stroke="#064B70" strokeWidth="6.8" strokeLinecap="round" opacity="0.64" />
            <Path d="M8.8 40.5 C13.5 23.5 27.8 10.7 44.8 8.6" fill="none" stroke={'url(#' + waterGradientId + '-front)'} strokeWidth="3.5" strokeLinecap="round" />
            <Path d="M13.5 34.5 C19 22.5 30 14.5 42 12.5" fill="none" stroke="#F4FFFF" strokeWidth="1.15" strokeLinecap="round" opacity="0.92" />
            <Path d="M55.2 91.4 C72.2 89.3 86.5 76.5 91.2 59.5" fill="none" stroke="#07517B" strokeWidth="6.8" strokeLinecap="round" opacity="0.56" />
            <Path d="M55.2 91.4 C72.2 89.3 86.5 76.5 91.2 59.5" fill="none" stroke="#72E8F1" strokeWidth="3.6" strokeLinecap="round" />
            <Path d="M59 87.5 C73 83.5 83 72.5 87 60" fill="none" stroke="#E8FFFF" strokeWidth="1.15" strokeLinecap="round" opacity="0.82" />
            <Path d="M12.5 57 C16.4 72.8 29.7 84.6 45.5 87.8" fill="none" stroke="#3DB5E6" strokeWidth="1.3" strokeLinecap="round" opacity="0.82" />
            <Path d="M87.5 43 C83.6 27.2 70.3 15.4 54.5 12.2" fill="none" stroke="#E4FFFF" strokeWidth="1.35" strokeLinecap="round" opacity="0.9" />
            <Path d="M17 31 C22 23 29 18 37 15" fill="none" stroke="#FFFFFF" strokeWidth="1.15" strokeLinecap="round" opacity="0.9" />
            <Path d="M63 85 C71 82 78 76 83 68" fill="none" stroke="#A9F8FF" strokeWidth="1.15" strokeLinecap="round" opacity="0.9" />
            <Circle cx="10.5" cy="49" r="1.8" fill="#E8FFFF" />
            <Circle cx="89.5" cy="51" r="1.6" fill="#B9FBFF" />
            <Circle cx="49" cy="9.5" r="1.45" fill="#FFFFFF" />
            <Circle cx="51" cy="90.5" r="1.45" fill="#BDFBFF" />
          </Svg>
          {Array.from({ length: size >= 72 ? 8 : 5 }, (_, index) => (
            <WaterDroplet
              key={'water-drop-' + index}
              size={size}
              index={index}
              count={size >= 72 ? 8 : 5}
            />
          ))}
        </Animated.View>
      ) : null}

      {slug === 'horror' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.horrorFront,
            {
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Defs>
              <LinearGradient id={horrorGradientId} x1="0%" y1="100%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor="#100609" />
                <Stop offset="38%" stopColor="#4D0A18" />
                <Stop offset="72%" stopColor="#C8203B" />
                <Stop offset="100%" stopColor="#FF9AA7" />
              </LinearGradient>
            </Defs>

            {/* Cursed obsidian ring, broken crimson inlay and blood-red highlights. */}
            <Circle cx="50" cy="50" r="47.2" fill="none" stroke="#050405" strokeWidth="8" />
            <Circle cx="50" cy="50" r="45.5" fill="none" stroke="#310711" strokeWidth="5.4" />
            <Circle cx="50" cy="50" r="45.5" fill="none" stroke={'url(#' + horrorGradientId + ')'} strokeWidth="2.7" strokeDasharray="82 7 42 10 64 12" />
            <Circle cx="50" cy="50" r="40.8" fill="none" stroke="#8D172B" strokeWidth="1.2" strokeDasharray="2 7 16 5" opacity="0.92" />
            <Path d="M12.5 36.5 C17 23 27 15 39 12.5" fill="none" stroke="#FF9BA8" strokeWidth="1.35" strokeLinecap="round" opacity="0.84" />
            <Path d="M61 87 C74 83 84 73 87.5 61" fill="none" stroke="#E9344D" strokeWidth="1.6" strokeLinecap="round" opacity="0.9" />
            <Path d="M17 19 L22 22 L19 27 L24 30" fill="none" stroke="#F14A5E" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <Path d="M83 81 L78 78 L81 73 L76 70" fill="none" stroke="#F14A5E" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx="50" cy="4.5" r="1.55" fill="#FFCCD1" />
            <Circle cx="95.5" cy="50" r="1.3" fill="#FF596D" />
            <Circle cx="50" cy="95.5" r="1.3" fill="#FF596D" />
            <Circle cx="4.5" cy="50" r="1.55" fill="#FFCCD1" />
            <Circle cx="31" cy="9.5" r="1.05" fill="#FF6D7D" opacity="0.9" />
            <Circle cx="69" cy="90.5" r="1.05" fill="#FF6D7D" opacity="0.9" />
          </Svg>

          {Array.from({ length: size >= 72 ? 10 : 6 }, (_, index) => (
            <HorrorRift key={'rift-' + index} size={size} index={index} count={size >= 72 ? 10 : 6} />
          ))}
        </Animated.View>
      ) : null}

      {slug === 'spooky' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.spookyFront,
            {
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Defs>
              <LinearGradient id={spookyGradientId} x1="0%" y1="100%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor="#07110F" />
                <Stop offset="34%" stopColor="#194D43" />
                <Stop offset="72%" stopColor="#8EDFCB" />
                <Stop offset="100%" stopColor="#F0FFF9" />
              </LinearGradient>
            </Defs>

            {/* Moonlit obsidian rim with a cold spectral-metal edge. */}
            <Circle cx="50" cy="50" r="47.2" fill="none" stroke="#030807" strokeWidth="8" />
            <Circle cx="50" cy="50" r="45.5" fill="none" stroke="#14362F" strokeWidth="5.2" />
            <Circle cx="50" cy="50" r="45.5" fill="none" stroke={'url(#' + spookyGradientId + ')'} strokeWidth="2.8" strokeDasharray="94 8 42 11 58 10" />
            <Circle cx="50" cy="50" r="40.8" fill="none" stroke="#75CFB8" strokeWidth="1.2" strokeDasharray="2 7 13 5" opacity="0.86" />
            <Path d="M12.5 36.5 C17 23 27 15 39 12.5" fill="none" stroke="#E4FFF6" strokeWidth="1.35" strokeLinecap="round" opacity="0.86" />
            <Path d="M61 87 C74 83 84 73 87.5 61" fill="none" stroke="#78DCC3" strokeWidth="1.6" strokeLinecap="round" opacity="0.9" />
            <Path d="M17 19 L22 22 L19 27 L24 30" fill="none" stroke="#A3EFDA" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            <Path d="M83 81 L78 78 L81 73 L76 70" fill="none" stroke="#A3EFDA" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx="50" cy="4.5" r="1.5" fill="#F1FFFA" />
            <Circle cx="95.5" cy="50" r="1.3" fill="#B3F7E4" />
            <Circle cx="50" cy="95.5" r="1.3" fill="#B3F7E4" />
            <Circle cx="4.5" cy="50" r="1.5" fill="#F1FFFA" />
            <Circle cx="31" cy="9.5" r="1.05" fill="#A9F5DE" opacity="0.9" />
            <Circle cx="69" cy="90.5" r="1.05" fill="#A9F5DE" opacity="0.9" />
          </Svg>

          {Array.from({ length: size >= 72 ? 8 : 6 }, (_, index) => (
            <SpookyWisp key={'wisp-' + index} size={size} index={index} count={size >= 72 ? 8 : 6} />
          ))}
        </Animated.View>
      ) : null}

      {slug === 'snowfall' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.snowfallFront,
            {
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Defs>
              <LinearGradient id={snowfallGradientId} x1="0%" y1="100%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor="#38566D" />
                <Stop offset="28%" stopColor="#8BBBD1" />
                <Stop offset="55%" stopColor="#F7FEFF" />
                <Stop offset="78%" stopColor="#A9DDEC" />
                <Stop offset="100%" stopColor="#527D98" />
              </LinearGradient>
            </Defs>

            {/* Frosted silver rim with a clear ice-glass edge. */}
            <Circle cx="50" cy="50" r="47.2" fill="none" stroke="#07121B" strokeWidth="8" />
            <Circle cx="50" cy="50" r="45.5" fill="none" stroke="#38566D" strokeWidth="5.2" />
            <Circle cx="50" cy="50" r="45.5" fill="none" stroke={'url(#' + snowfallGradientId + ')'} strokeWidth="2.9" strokeDasharray="88 6 36 9 68 9" />
            <Circle cx="50" cy="50" r="40.8" fill="none" stroke="#DFF8FF" strokeWidth="1.15" strokeDasharray="2 7 13 5" opacity="0.9" />
            <Path d="M12.5 36.5 C17 23 27 15 39 12.5" fill="none" stroke="#FFFFFF" strokeWidth="1.45" strokeLinecap="round" opacity="0.92" />
            <Path d="M61 87 C74 83 84 73 87.5 61" fill="none" stroke="#9CD7E9" strokeWidth="1.6" strokeLinecap="round" opacity="0.9" />
            <Path d="M17 19 L22 22 L19 27 L24 30 M83 81 L78 78 L81 73 L76 70" fill="none" stroke="#DDF8FF" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
            <Path d="M50 2.8 L52.2 7.1 L50 9.4 L47.8 7.1Z M97.2 50 L92.9 52.2 L90.6 50 L92.9 47.8Z M50 97.2 L52.2 92.9 L50 90.6 L47.8 92.9Z M2.8 50 L7.1 52.2 L9.4 50 L7.1 47.8Z" fill="#F1FCFF" />
            <Circle cx="31" cy="9.5" r="1.05" fill="#FFFFFF" opacity="0.96" />
            <Circle cx="69" cy="90.5" r="1.05" fill="#BFEAF7" opacity="0.96" />
          </Svg>

          {Array.from({ length: size >= 72 ? 10 : 6 }, (_, index) => (
            <SnowCrystal
              key={'snow-crystal-' + index}
              size={size}
              index={index}
              count={size >= 72 ? 10 : 6}
            />
          ))}
        </Animated.View>
      ) : null}

      {slug === 'shadow-cat' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.shadowCatFront,
            {
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Defs>
              <LinearGradient id={shadowCatGradientId} x1="0%" y1="100%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor="#26331D" />
                <Stop offset="26%" stopColor="#53663B" />
                <Stop offset="54%" stopColor="#D8FF72" />
                <Stop offset="78%" stopColor="#AFC785" />
                <Stop offset="100%" stopColor="#35452B" />
              </LinearGradient>
            </Defs>

            {/* Obsidian ring with a restrained olive-lime inlay. */}
            <Circle cx="50" cy="50" r="47.2" fill="none" stroke="#030503" strokeWidth="8" />
            <Circle cx="50" cy="50" r="45.5" fill="none" stroke="#171D13" strokeWidth="5.4" />
            <Circle cx="50" cy="50" r="45.5" fill="none" stroke={'url(#' + shadowCatGradientId + ')'} strokeWidth="2.5" strokeDasharray="96 8 44 10 56 8" />
            <Circle cx="50" cy="50" r="41" fill="none" stroke="#627846" strokeWidth="1.1" strokeDasharray="2 7 13 5" opacity="0.84" />

            {/* Small pointed ears grow out of the upper rim, not across the portrait. */}
            <Path d="M15.5 25 L22.5 2.8 Q24.5 -1.2 28 2.2 L46 20 C35.5 17 24.5 19 15.5 25Z" fill="#070A06" stroke="#778C54" strokeWidth="1.65" strokeLinejoin="round" />
            <Path d="M84.5 25 L77.5 2.8 Q75.5 -1.2 72 2.2 L54 20 C64.5 17 75.5 19 84.5 25Z" fill="#070A06" stroke="#778C54" strokeWidth="1.65" strokeLinejoin="round" />
            <Path d="M23 19 L24.8 6.2 L39.5 18.2Z" fill="#536541" stroke="#A9C77C" strokeWidth="0.8" />
            <Path d="M77 19 L75.2 6.2 L60.5 18.2Z" fill="#536541" stroke="#A9C77C" strokeWidth="0.8" />

            {/* Tiny luminous eyes sit on the outer rim so the avatar stays clear. */}
            <Path d="M5.8 50 Q8.8 47.2 11.8 50 Q8.8 52.8 5.8 50Z" fill="#D8FF72" opacity="0.88" />
            <Path d="M94.2 50 Q91.2 47.2 88.2 50 Q91.2 52.8 94.2 50Z" fill="#D8FF72" opacity="0.88" />
            <Path d="M8.8 48.6 L8.8 51.4 M91.2 48.6 L91.2 51.4" fill="none" stroke="#26331D" strokeWidth="0.9" strokeLinecap="round" />

            {/* A restrained curling tail follows the lower outer edge. */}
            <Path d="M68 91 C78 96 91 90 88 80 C86 74 80 76 80 81" fill="none" stroke="#52663A" strokeWidth="2.2" strokeLinecap="round" />
            <Path d="M72 91 C80 94 87 89 85 82" fill="none" stroke="#D8FF72" strokeWidth="1.05" strokeLinecap="round" opacity="0.82" />

            <Path d="M13 36.5 C17.5 23.8 27 16 39 13" fill="none" stroke="#F1FFD0" strokeWidth="1.3" strokeLinecap="round" opacity="0.78" />
            <Path d="M61 87 C74 83 83.5 73.8 87 61.5" fill="none" stroke="#8AA665" strokeWidth="1.45" strokeLinecap="round" opacity="0.82" />
            <Circle cx="50" cy="4.7" r="1.3" fill="#E9FFC0" />
            <Circle cx="95.3" cy="50" r="1.1" fill="#B8D98A" />
            <Circle cx="50" cy="95.3" r="1.1" fill="#B8D98A" />
            <Circle cx="4.7" cy="50" r="1.3" fill="#E9FFC0" />
          </Svg>
        </Animated.View>
      ) : null}

      {slug === 'fire-flow' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.fireFront,
            {
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Defs>
              <LinearGradient id={fireGradientId} x1="0%" y1="100%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor="#7C1912" />
                <Stop offset="30%" stopColor="#D9341E" />
                <Stop offset="62%" stopColor="#FF8A31" />
                <Stop offset="100%" stopColor="#FFD58A" />
              </LinearGradient>
            </Defs>

            {/* Deep enamel base, hot rim and fine gold edge. */}
            <Circle cx="50" cy="50" r="45.5" fill="none" stroke="#210A08" strokeWidth="8" />
            <Circle cx="50" cy="50" r="45.5" fill="none" stroke="#A82C1B" strokeWidth="5.2" opacity="0.96" />
            <Circle cx="50" cy="50" r="45.5" fill="none" stroke={'url(#' + fireGradientId + ')'} strokeWidth="3.2" />
            <Circle cx="50" cy="50" r="41.1" fill="none" stroke="#3A110C" strokeWidth="2.2" />
            <Circle cx="50" cy="50" r="39.5" fill="none" stroke="#FFC36A" strokeWidth="0.9" opacity="0.82" />
            <Circle cx="50" cy="50" r="48.1" fill="none" stroke="#FF7030" strokeWidth="0.9" opacity="0.72" />

            {/* Small polished details make the rim read like a designed collectible. */}
            <Path d="M13.2 37.2 C16.8 25.4 25.2 16.9 37.2 13.2" fill="none" stroke="#FFE0A4" strokeWidth="1.2" strokeLinecap="round" opacity="0.82" />
            <Path d="M62.8 86.8 C74.7 83.2 83.2 74.6 86.8 62.8" fill="none" stroke="#FF9B45" strokeWidth="1.5" strokeLinecap="round" opacity="0.76" />
            <Circle cx="50" cy="4.7" r="1.45" fill="#FFE2A2" />
            <Circle cx="95.3" cy="50" r="1.45" fill="#FFB35A" />
            <Circle cx="50" cy="95.3" r="1.45" fill="#FFB35A" />
            <Circle cx="4.7" cy="50" r="1.45" fill="#FFE2A2" />
          </Svg>

          {Array.from({ length: 12 }, (_, index) => (
            <FlameTongue key={index} size={size} index={index} />
          ))}
          {Array.from({ length: size >= 72 ? 8 : 4 }, (_, index) => (
            <FireEmber
              key={'ember-' + index}
              size={size}
              index={index}
              count={size >= 72 ? 8 : 4}
            />
          ))}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  effectLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  fireAura: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  horrorAura: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  spookyAura: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  snowfallAura: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  shadowCatAura: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  horrorFront: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
    zIndex: 3,
    elevation: 3,
  },
  spookyFront: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
    zIndex: 3,
    elevation: 3,
  },
  snowfallFront: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
    zIndex: 3,
    elevation: 3,
  },
  shadowCatFront: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
    zIndex: 3,
    elevation: 3,
  },
  waterFront: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
    zIndex: 3,
    elevation: 3,
  },
  fireFront: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
    zIndex: 3,
    elevation: 3,
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
