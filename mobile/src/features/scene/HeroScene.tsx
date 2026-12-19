// The living sea at the top of the app: the sky follows the sun at the angler's place,
// and the boat on the water is the chosen country's traditional one, gently riding the swell.
import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { sunTimes } from "../../core/astro";
import type { CountryId } from "../../core/countries";
import { boatFor, shoreFor } from "./boats";
import { tt } from "../../i18n";

export type Phase = "night" | "dawn" | "day" | "dusk";

export function phaseAt(t: Date, lat: number, lng: number): Phase {
  const noon = new Date(t);
  noon.setHours(12, 0, 0, 0);
  const s = sunTimes(noon, lat, lng);
  const h = 3600e3;
  if (+t < +s.sunrise - h || +t > +s.sunset + h) return "night";
  if (Math.abs(+t - +s.sunrise) <= h) return "dawn";
  if (Math.abs(+t - +s.sunset) <= h) return "dusk";
  return "day";
}

const SKY: Record<Phase, [string, string, string]> = {
  night: ["#020a10", "#0a2433", "#1a4555"],
  dawn: ["#1b2f4a", "#5d5a7d", "#f0b07a"],
  day: ["#1f6f8f", "#6fb3c6", "#e6d8b6"],
  dusk: ["#0e3a4a", "#2f6f76", "#e9b27a"],
};
const SEA: Record<Phase, [string, string]> = {
  night: ["#0a2633", "#03090e"],
  dawn: ["#2a4a5e", "#0b2430"],
  day: ["#2c7f8f", "#0d3e4c"],
  dusk: ["#1f5b66", "#0a2b35"],
};

type Props = { country: CountryId; phase: Phase; height?: number; children?: ReactNode };

export function HeroScene({ country, phase, height = 330, children }: Props) {
  const { width } = useWindowDimensions();
  const W = Math.min(width, 640);
  // The horizon sits high enough that open water shows above the score card, so the boat floats.
  const horizon = Math.round(height * 0.52);
  const night = phase === "night";
  const [s0, s1, s2] = SKY[phase];
  const [w0, w1] = SEA[phase];
  const orb = night
    ? { x: W * 0.5, y: height * 0.2, r: 15, c: "#f6e4b8" }
    : phase === "day"
      ? { x: W * 0.5, y: height * 0.17, r: 19, c: "#fff6dc" }
      : { x: W * 0.5, y: horizon - 16, r: 21, c: "#ffe3b0" };
  // Sun or moon in the middle of the sky: clear of the place name on one side and the
  // location button on the other, in both reading directions.

  // The boat rides the swell, and the light breathes a little.
  const swell = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const nd = Platform.OS !== "web";
    const loop = (v: Animated.Value, ms: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: nd }),
          Animated.timing(v, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: nd }),
        ]),
      );
    const a = loop(swell, 2200), b = loop(glow, 3200);
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [swell, glow]);

  const boat = boatFor(country);
  const ink = night ? "#01060a" : "#0b1f26";
  const boatW = Math.min(118, W * 0.3);

  return (
    <View style={[st.wrap, { height }]}>
      <Svg width="100%" height={height} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={s0} />
            <Stop offset="0.6" stopColor={s1} />
            <Stop offset="1" stopColor={s2} />
          </LinearGradient>
          <LinearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={w0} />
            <Stop offset="1" stopColor={w1} />
          </LinearGradient>
          <RadialGradient id="halo" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor={orb.c} stopOpacity={night ? 0.45 : 0.7} />
            <Stop offset="1" stopColor={orb.c} stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id="path" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={orb.c} stopOpacity={night ? 0.45 : 0.6} />
            <Stop offset="1" stopColor={orb.c} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect width={W} height={height} fill="url(#sky)" />
        {night &&
          STARS.map(([x, y, r], i) => <Circle key={i} cx={x * W} cy={y * horizon} r={r} fill="#ffffff" opacity={0.5 + (i % 3) * 0.2} />)}
        <Circle cx={orb.x} cy={orb.y} r={orb.r * 4} fill="url(#halo)" />
        <Circle cx={orb.x} cy={orb.y} r={orb.r} fill={orb.c} />
        <G transform={`translate(0 ${horizon - 40}) scale(${W / 400} 1)`}>
          <Path d={shoreFor(country)} fill={ink} opacity={0.55} />
        </G>
        <Rect y={horizon} width={W} height={height - horizon} fill="url(#sea)" />
        <Path d={`M${orb.x - 20} ${horizon} L${orb.x + 20} ${horizon} L${orb.x + 60} ${height} L${orb.x - 60} ${height}Z`} fill="url(#path)" />
        {[0.1, 0.3, 0.55].map((f, i) => (
          <Path
            key={i}
            d={`M0 ${horizon + 10 + f * 60} C${W * 0.25} ${horizon + 4 + f * 60} ${W * 0.5} ${horizon + 16 + f * 60} ${W} ${horizon + 8 + f * 60}`}
            stroke={orb.c}
            strokeOpacity={0.14}
            fill="none"
          />
        ))}
      </Svg>
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          // "right" flips to the left in Arabic: the boat always sails on the side away from the text.
          right: W * 0.2,
          top: horizon - boatW * 0.6 + 6,
          width: boatW,
          height: boatW * 0.6,
          transform: [
            { translateY: swell.interpolate({ inputRange: [0, 1], outputRange: [-2, 3] }) },
            { rotate: swell.interpolate({ inputRange: [0, 1], outputRange: ["-1.5deg", "1.5deg"] }) },
          ],
        }}
        accessibilityLabel={tt("{0} على البحر", boat.name)}
      >
        <Svg width="100%" height="100%" viewBox="0 0 120 72">
          {boat.sails.map((d, i) => (
            <Path key={i} d={d} fill={ink} opacity={i === 0 ? 0.94 : 0.82} />
          ))}
          {boat.frame && <Path d={boat.frame} stroke={ink} strokeWidth={3} fill="none" />}
          <Path d={boat.hull} fill={ink} />
        </Svg>
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: "#fff", opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, night ? 0.015 : 0.035] }) }]}
      />
      <View style={StyleSheet.absoluteFill}>{children}</View>
    </View>
  );
}

const STARS: [number, number, number][] = [
  [0.08, 0.12, 1.1], [0.2, 0.3, 0.8], [0.33, 0.08, 1.2], [0.46, 0.22, 0.7], [0.58, 0.1, 1], [0.86, 0.12, 0.9],
  [0.93, 0.36, 0.8], [0.12, 0.5, 0.7], [0.4, 0.44, 0.9], [0.66, 0.5, 0.6], [0.28, 0.62, 0.6], [0.8, 0.6, 0.7],
];

const st = StyleSheet.create({
  wrap: { width: "100%", overflow: "hidden", borderBottomLeftRadius: 36, borderBottomRightRadius: 36, backgroundColor: "#06121a" },
});
