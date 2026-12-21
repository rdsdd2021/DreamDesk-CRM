import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import {
  BatteryCharging,
  Bell,
  Check,
  Globe,
  Lock,
  Mic,
  PhoneCall,
  PhoneIncoming,
  ShieldCheck,
  Signal,
} from "lucide-react-native";
import { useTheme } from "../context/ThemeContext";

export type OnboardingStepKey =
  | "permissions"
  | "sim"
  | "recording"
  | "overlay"
  | "battery"
  | "server";

interface OnboardingGraphicProps {
  step: OnboardingStepKey;
  completed?: boolean;
  isGoogleDialer?: boolean;
  hostLabel?: string;
}

export function OnboardingGraphic({
  step,
  completed = false,
  isGoogleDialer = false,
  hostLabel,
}: OnboardingGraphicProps) {
  const { colors, isDark } = useTheme();
  const floatA = useRef(new Animated.Value(0)).current;
  const floatB = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loopA = Animated.loop(
      Animated.sequence([
        Animated.timing(floatA, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatA, {
          toValue: 0,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    const loopB = Animated.loop(
      Animated.sequence([
        Animated.timing(floatB, {
          toValue: 1,
          duration: 2900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatB, {
          toValue: 0,
          duration: 2900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    const loopP = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1900,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 1900,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loopA.start();
    loopB.start();
    loopP.start();
    return () => {
      loopA.stop();
      loopB.stop();
      loopP.stop();
    };
  }, [floatA, floatB, pulse]);

  const yA = floatA.interpolate({ inputRange: [0, 1], outputRange: [3, -5] });
  const yB = floatB.interpolate({ inputRange: [0, 1], outputRange: [-4, 4] });
  const scalePulse = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.07] });

  const accent = completed ? colors.success : colors.primary;
  const accentSoft = completed ? colors.successMuted : colors.primaryMuted;
  const cardShadow = isDark
    ? { shadowColor: "#000000", shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8 }
    : { shadowColor: "#0f172a", shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 5 };

  const displayHost = (hostLabel || "dreamdesk.assistt.in")
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "");

  return (
    <View style={styles.stage}>
      {/* Soft radial glow & dashed editorial arcs (inspired by layered UI mockups) */}
      <Animated.View
        style={[
          styles.glowRing,
          {
            backgroundColor: accentSoft,
            borderColor: accent + "22",
            transform: [{ scale: scalePulse }],
          },
        ]}
      />
      <Svg width={290} height={190} viewBox="0 0 290 190" style={styles.arcSvg}>
        <Path
          d="M28 148 C 72 24, 218 24, 262 148"
          fill="none"
          stroke={colors.borderStrong}
          strokeWidth="1.2"
          strokeDasharray="5 6"
          opacity={isDark ? 0.65 : 0.9}
        />
        <Path
          d="M66 168 C 110 88, 180 88, 224 168"
          fill="none"
          stroke={accent + "44"}
          strokeWidth="1.2"
          strokeDasharray="4 6"
        />
        <Circle cx="46" cy="58" r="3" fill={accent + "66"} />
        <Circle cx="246" cy="64" r="3.5" fill={colors.success + "77"} />
        <Circle cx="26" cy="128" r="2.5" fill={colors.warning + "77"} />
      </Svg>

      {/* Step 1: Permissions — Floating Shield Card + Satellite Permission Chips */}
      {step === "permissions" && (
        <View style={styles.composition}>
          <Animated.View
            style={[
              styles.chipFloatLeft,
              cardShadow,
              { backgroundColor: colors.card, borderColor: colors.border, transform: [{ translateY: yB }] },
            ]}
          >
            <View style={[styles.microIcon, { backgroundColor: colors.primaryMuted }]}>
              <PhoneCall size={12} color={colors.primary} />
            </View>
            <Text style={[styles.chipText, { color: colors.textPrimary }]}>Call Logs</Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.chipFloatRight,
              cardShadow,
              { backgroundColor: colors.card, borderColor: colors.border, transform: [{ translateY: yB }] },
            ]}
          >
            <View style={[styles.microIcon, { backgroundColor: colors.warningMuted }]}>
              <Bell size={12} color={colors.warning} />
            </View>
            <Text style={[styles.chipText, { color: colors.textPrimary }]}>Live Alerts</Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.mainCard,
              cardShadow,
              { backgroundColor: colors.card, borderColor: accent + "55", transform: [{ translateY: yA }] },
            ]}
          >
            <View style={[styles.centerBadge, { backgroundColor: accentSoft }]}>
              <ShieldCheck size={28} color={accent} />
            </View>
            <Text style={[styles.mainCardTitle, { color: colors.textPrimary }]}>
              {completed ? "Access Verified" : "Privacy Guard"}
            </Text>
            <Text style={[styles.mainCardSub, { color: colors.textMuted }]}>
              On-device filtering enabled
            </Text>
            <View style={[styles.statusBarTrack, { backgroundColor: colors.cardMuted }]}>
              <View
                style={[
                  styles.statusBarFill,
                  { backgroundColor: accent, width: completed ? "100%" : "45%" },
                ]}
              />
            </View>
          </Animated.View>
        </View>
      )}

      {/* Step 2: Dual SIM — Personal SIM tucked behind active Work SIM card */}
      {step === "sim" && (
        <View style={styles.composition}>
          <Animated.View
            style={[
              styles.simCardBack,
              cardShadow,
              {
                backgroundColor: colors.cardMuted,
                borderColor: colors.border,
                transform: [{ rotate: "-7deg" }, { translateY: yB }],
              },
            ]}
          >
            <View style={styles.simTopRow}>
              <Text style={[styles.simLabel, { color: colors.textMuted }]}>SIM 2 · Personal</Text>
              <Lock size={12} color={colors.textMuted} />
            </View>
            <View style={[styles.simChipBox, { borderColor: colors.borderStrong }]} />
            <Text style={[styles.simFoot, { color: colors.textMuted }]}>Excluded · Private</Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.simCardFront,
              cardShadow,
              {
                backgroundColor: colors.card,
                borderColor: accent,
                transform: [{ rotate: "3deg" }, { translateY: yA }],
              },
            ]}
          >
            <View style={styles.simTopRow}>
              <View style={[styles.livePill, { backgroundColor: accentSoft }]}>
                <View style={[styles.liveDot, { backgroundColor: accent }]} />
                <Text style={[styles.livePillText, { color: accent }]}>WORK SIM</Text>
              </View>
              <Signal size={14} color={accent} />
            </View>
            <View style={[styles.simChipBox, { backgroundColor: accentSoft, borderColor: accent + "66" }]} />
            <Text style={[styles.simFootStrong, { color: colors.textPrimary }]}>Synced to CRM</Text>
          </Animated.View>
        </View>
      )}

      {/* Step 3: Recording — Floating Waveform Card */}
      {step === "recording" && (
        <View style={styles.composition}>
          <Animated.View
            style={[
              styles.audioMainCard,
              cardShadow,
              { backgroundColor: colors.card, borderColor: colors.border, transform: [{ translateY: yA }] },
            ]}
          >
            <View style={styles.audioHead}>
              <View style={[styles.microIconLg, { backgroundColor: isGoogleDialer ? colors.warningMuted : accentSoft }]}>
                <Mic size={16} color={isGoogleDialer ? colors.warning : accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.audioTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                  call_2026_connected.m4a
                </Text>
                <Text style={[styles.audioSub, { color: colors.textMuted }]}>
                  {isGoogleDialer ? "Custom folder / 3rd-party" : "Auto-matched after call"}
                </Text>
              </View>
            </View>

            <View style={styles.waveRow}>
              {[12, 22, 16, 30, 20, 28, 14, 24, 18, 26, 12, 20, 15].map((h, i) => (
                <View
                  key={i}
                  style={{
                    width: 4,
                    height: h,
                    borderRadius: 99,
                    backgroundColor: i < 8 ? accent : colors.borderStrong,
                  }}
                />
              ))}
            </View>

            <View style={styles.audioFoot}>
              <Text style={[styles.audioMeta, { color: colors.textMuted }]}>02:14</Text>
              <View style={[styles.livePill, { backgroundColor: colors.successMuted }]}>
                <Check size={10} color={colors.success} />
                <Text style={[styles.livePillText, { color: colors.success }]}>CLOUD READY</Text>
              </View>
            </View>
          </Animated.View>
        </View>
      )}

      {/* Step 4: Caller ID Overlay — Minimal Phone Outline + Pop-Out Truecaller Card */}
      {step === "overlay" && (
        <View style={styles.composition}>
          <View
            style={[
              styles.phoneOutline,
              { backgroundColor: colors.cardMuted, borderColor: colors.borderStrong },
            ]}
          >
            <View style={[styles.phoneNotch, { backgroundColor: colors.borderStrong }]} />
            <View style={[styles.phoneRingBtn, { backgroundColor: colors.successMuted }]}>
              <PhoneIncoming size={14} color={colors.success} />
            </View>
          </View>

          <Animated.View
            style={[
              styles.callerPopupCard,
              cardShadow,
              { backgroundColor: colors.card, borderColor: accent, transform: [{ translateY: yA }] },
            ]}
          >
            <View style={styles.callerTop}>
              <View style={[styles.avatarCircle, { backgroundColor: accentSoft }]}>
                <Text style={[styles.avatarText, { color: accent }]}>AS</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.callerName, { color: colors.textPrimary }]}>Aarav Sharma</Text>
                <Text style={[styles.callerMeta, { color: colors.textMuted }]}>LD-1042 · B.Tech Lead</Text>
              </View>
              <View style={[styles.livePill, { backgroundColor: colors.successMuted }]}>
                <Text style={[styles.livePillText, { color: colors.success }]}>HOT</Text>
              </View>
            </View>
            <View style={[styles.callerNoteStrip, { backgroundColor: colors.cardMuted }]}>
              <Text style={[styles.callerNoteText, { color: colors.textSecondary }]} numberOfLines={1}>
                Last: Interested · Callback requested
              </Text>
            </View>
          </Animated.View>
        </View>
      )}

      {/* Step 5: Battery — Always-On Sync Card */}
      {step === "battery" && (
        <View style={styles.composition}>
          <Animated.View
            style={[
              styles.mainCard,
              cardShadow,
              { backgroundColor: colors.card, borderColor: completed ? colors.success + "66" : colors.border, transform: [{ translateY: yA }] },
            ]}
          >
            <View style={[styles.centerBadge, { backgroundColor: completed ? colors.successMuted : colors.warningMuted }]}>
              <BatteryCharging size={28} color={completed ? colors.success : colors.warning} />
            </View>
            <Text style={[styles.mainCardTitle, { color: colors.textPrimary }]}>
              {completed ? "Unrestricted" : "Stay Awake"}
            </Text>
            <View style={styles.batteryMetaRow}>
              <View style={[styles.liveDot, { backgroundColor: completed ? colors.success : colors.warning }]} />
              <Text style={[styles.mainCardSub, { color: colors.textMuted }]}>
                {completed ? "Sync & alerts active 24/7" : "Exempt from battery saver"}
              </Text>
            </View>
          </Animated.View>
        </View>
      )}

      {/* Step 6: Server — Active Host Card */}
      {step === "server" && (
        <View style={styles.composition}>
          <Animated.View
            style={[
              styles.serverBackCard,
              cardShadow,
              { backgroundColor: colors.cardMuted, borderColor: colors.border, transform: [{ translateY: yB }] },
            ]}
          >
            <Text style={[styles.serverBackText, { color: colors.textMuted }]}>dreamdesk.assistt.in</Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.serverFrontCard,
              cardShadow,
              { backgroundColor: colors.card, borderColor: accent + "66", transform: [{ translateY: yA }] },
            ]}
          >
            <View style={[styles.microIconLg, { backgroundColor: accentSoft }]}>
              <Globe size={18} color={accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.audioTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                {displayHost}
              </Text>
              <View style={styles.batteryMetaRow}>
                <View style={[styles.liveDot, { backgroundColor: completed ? colors.success : accent }]} />
                <Text style={[styles.audioSub, { color: colors.textMuted }]}>
                  {completed ? "Background sync live" : "Ready to connect"}
                </Text>
              </View>
            </View>
          </Animated.View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    height: 196,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  glowRing: {
    position: "absolute",
    width: 148,
    height: 148,
    borderRadius: 74,
    borderWidth: 1,
  },
  arcSvg: {
    position: "absolute",
  },
  composition: {
    width: "100%",
    maxWidth: 310,
    height: 176,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  mainCard: {
    width: 210,
    borderRadius: 20,
    borderWidth: 1.5,
    paddingVertical: 16,
    paddingHorizontal: 16,
    alignItems: "center",
    gap: 6,
  },
  centerBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  mainCardTitle: {
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  mainCardSub: {
    fontSize: 11.5,
    fontWeight: "500",
  },
  statusBarTrack: {
    width: "100%",
    height: 5,
    borderRadius: 99,
    marginTop: 4,
    overflow: "hidden",
  },
  statusBarFill: {
    height: "100%",
    borderRadius: 99,
  },
  chipFloatLeft: {
    position: "absolute",
    left: 2,
    top: 20,
    zIndex: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  chipFloatRight: {
    position: "absolute",
    right: 2,
    bottom: 22,
    zIndex: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  chipText: {
    fontSize: 11,
    fontWeight: "700",
  },
  microIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  microIconLg: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  simCardBack: {
    position: "absolute",
    left: 44,
    top: 28,
    width: 146,
    height: 112,
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    justifyContent: "space-between",
  },
  simCardFront: {
    position: "absolute",
    right: 40,
    bottom: 20,
    width: 162,
    height: 120,
    borderRadius: 18,
    borderWidth: 1.8,
    padding: 12,
    justifyContent: "space-between",
    zIndex: 3,
  },
  simTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  simLabel: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  simChipBox: {
    width: 34,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.2,
  },
  simFoot: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  simFootStrong: {
    fontSize: 12,
    fontWeight: "800",
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  livePillText: {
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  audioMainCard: {
    width: 268,
    borderRadius: 20,
    borderWidth: 1.2,
    padding: 14,
    gap: 12,
  },
  audioHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  audioTitle: {
    fontSize: 12.5,
    fontWeight: "800",
  },
  audioSub: {
    fontSize: 11,
    marginTop: 1,
  },
  waveRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 36,
    paddingHorizontal: 4,
  },
  audioFoot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  audioMeta: {
    fontSize: 11,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  phoneOutline: {
    width: 112,
    height: 158,
    borderRadius: 22,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
  },
  phoneNotch: {
    width: 34,
    height: 4,
    borderRadius: 99,
  },
  phoneRingBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  callerPopupCard: {
    position: "absolute",
    width: 256,
    borderRadius: 18,
    borderWidth: 1.6,
    padding: 12,
    gap: 8,
    top: 40,
    zIndex: 5,
  },
  callerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  avatarCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 12,
    fontWeight: "800",
  },
  callerName: {
    fontSize: 13,
    fontWeight: "800",
  },
  callerMeta: {
    fontSize: 10.5,
    fontWeight: "500",
  },
  callerNoteStrip: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  callerNoteText: {
    fontSize: 11,
    fontWeight: "600",
  },
  batteryMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  serverBackCard: {
    position: "absolute",
    top: 32,
    width: 210,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: "center",
  },
  serverBackText: {
    fontSize: 11,
    fontWeight: "600",
  },
  serverFrontCard: {
    width: 256,
    borderRadius: 20,
    borderWidth: 1.6,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 22,
    zIndex: 3,
  },
});
