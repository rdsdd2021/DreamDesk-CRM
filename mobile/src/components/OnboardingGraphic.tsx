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
  Smartphone,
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

const WAVE_BARS = [10, 20, 14, 28, 18, 26, 13, 24, 16, 25, 11, 19, 14];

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
  const checkPop = useRef(new Animated.Value(completed ? 1 : 0)).current;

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
          duration: 2000,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 2000,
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

  useEffect(() => {
    Animated.spring(checkPop, {
      toValue: completed ? 1 : 0,
      friction: 6,
      tension: 120,
      useNativeDriver: true,
    }).start();
  }, [completed, checkPop]);

  const yA = floatA.interpolate({ inputRange: [0, 1], outputRange: [3, -5] });
  const yB = floatB.interpolate({ inputRange: [0, 1], outputRange: [-4, 4] });
  const scalePulse = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.07] });
  const popScale = checkPop.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] });

  const accent = completed ? colors.success : colors.brand;
  const accentSoft = completed ? colors.successMuted : colors.brandMuted;
  const surfaceBg = isDark ? "#18181f" : colors.card;
  const backSurfaceBg = isDark ? "#121217" : colors.cardMuted;

  const cardShadow = isDark
    ? {
        shadowColor: "#000000",
        shadowOpacity: 0.55,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: 10 },
        elevation: 9,
      }
    : {
        shadowColor: "#0f172a",
        shadowOpacity: 0.08,
        shadowRadius: 20,
        shadowOffset: { width: 0, height: 10 },
        elevation: 5,
      };

  const displayHost = (hostLabel || "dreamdesk.assistt.in")
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "");

  const renderCheckPop = () => {
    if (!completed) return null;
    return (
      <Animated.View
        style={[
          styles.checkPopBadge,
          cardShadow,
          {
            backgroundColor: colors.success,
            borderColor: surfaceBg,
            opacity: checkPop,
            transform: [{ scale: popScale }],
          },
        ]}
      >
        <Check size={14} color="#ffffff" strokeWidth={3} />
      </Animated.View>
    );
  };

  return (
    <View style={styles.stage}>
      {/* Soft radial glow & subtle dashed arcs */}
      <Animated.View
        style={[
          styles.glowRing,
          {
            backgroundColor: accentSoft,
            borderColor: accent + "28",
            transform: [{ scale: scalePulse }],
          },
        ]}
      />
      <Svg width={300} height={186} viewBox="0 0 300 186" style={styles.arcSvg}>
        <Path
          d="M28 144 C 74 22, 226 22, 272 144"
          fill="none"
          stroke={colors.borderStrong}
          strokeWidth="1.2"
          strokeDasharray="5 6"
          opacity={isDark ? 0.5 : 0.85}
        />
        <Path
          d="M68 164 C 114 86, 186 86, 232 164"
          fill="none"
          stroke={accent + "48"}
          strokeWidth="1.2"
          strokeDasharray="4 6"
        />
        <Circle cx="44" cy="54" r="3.5" fill={accent + "88"} />
        <Circle cx="256" cy="58" r="3.5" fill={colors.success + "88"} />
        <Circle cx="26" cy="124" r="2.5" fill={colors.primary + "66"} />
      </Svg>

      {/* Step 1: Permissions — Shield Card + Satellite Chips */}
      {step === "permissions" && (
        <View style={styles.composition}>
          <Animated.View
            style={[
              styles.chipFloatLeft,
              cardShadow,
              { backgroundColor: surfaceBg, borderColor: colors.border, transform: [{ translateY: yB }] },
            ]}
          >
            <View style={[styles.microIcon, { backgroundColor: colors.primaryMuted }]}>
              <PhoneCall size={11} color={colors.primary} />
            </View>
            <Text style={[styles.chipText, { color: colors.textPrimary }]}>Call Logs</Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.chipFloatTopRight,
              cardShadow,
              { backgroundColor: surfaceBg, borderColor: colors.border, transform: [{ translateY: yA }] },
            ]}
          >
            <View style={[styles.microIcon, { backgroundColor: accentSoft }]}>
              <Smartphone size={11} color={accent} />
            </View>
            <Text style={[styles.chipText, { color: colors.textPrimary }]}>SIM Info</Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.chipFloatRight,
              cardShadow,
              { backgroundColor: surfaceBg, borderColor: colors.border, transform: [{ translateY: yB }] },
            ]}
          >
            <View style={[styles.microIcon, { backgroundColor: colors.warningMuted }]}>
              <Bell size={11} color={colors.warning} />
            </View>
            <Text style={[styles.chipText, { color: colors.textPrimary }]}>Alerts</Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.mainCard,
              cardShadow,
              {
                backgroundColor: surfaceBg,
                borderColor: completed ? colors.success + "66" : accent + "50",
                transform: [{ translateY: yA }],
              },
            ]}
          >
            {renderCheckPop()}
            <View style={[styles.centerBadge, { backgroundColor: accentSoft }]}>
              <ShieldCheck size={28} color={accent} />
            </View>
            <Text style={[styles.mainCardTitle, { color: colors.textPrimary }]}>
              {completed ? "Access Verified" : "Privacy Guard"}
            </Text>
            <Text style={[styles.mainCardSub, { color: colors.textMuted }]}>
              {completed ? "Work calls ready to sync" : "On-device filtering enabled"}
            </Text>
            <View style={[styles.statusBarTrack, { backgroundColor: colors.cardMuted }]}>
              <View
                style={[
                  styles.statusBarFill,
                  { backgroundColor: accent, width: completed ? "100%" : "42%" },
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
                backgroundColor: backSurfaceBg,
                borderColor: colors.border,
                transform: [{ rotate: "-7deg" }, { translateY: yB }],
              },
            ]}
          >
            <View style={styles.simTopRow}>
              <Text style={[styles.simLabel, { color: colors.textMuted }]}>SIM 2 · Personal</Text>
              <Lock size={12} color={colors.textMuted} />
            </View>
            <View style={[styles.simChipBox, { borderColor: colors.borderStrong }]}>
              <View style={[styles.simChipLine, { backgroundColor: colors.borderStrong }]} />
            </View>
            <Text style={[styles.simFoot, { color: colors.textMuted }]}>Excluded · Private</Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.simCardFront,
              cardShadow,
              {
                backgroundColor: surfaceBg,
                borderColor: accent,
                transform: [{ rotate: "3deg" }, { translateY: yA }],
              },
            ]}
          >
            {renderCheckPop()}
            <View style={styles.simTopRow}>
              <View style={[styles.livePill, { backgroundColor: accentSoft }]}>
                <View style={[styles.liveDot, { backgroundColor: accent }]} />
                <Text style={[styles.livePillText, { color: accent }]}>
                  {completed ? "LIVE SYNC" : "WORK SIM"}
                </Text>
              </View>
              <Signal size={14} color={accent} />
            </View>
            <View
              style={[
                styles.simChipBox,
                { backgroundColor: accentSoft, borderColor: accent + "66" },
              ]}
            >
              <View style={[styles.simChipLine, { backgroundColor: accent + "66" }]} />
            </View>
            <Text style={[styles.simFootStrong, { color: colors.textPrimary }]}>
              {completed ? "Synced to DreamDesk" : "Tap to select slot"}
            </Text>
          </Animated.View>
        </View>
      )}

      {/* Step 3: Recording — Elevated Waveform Player Card */}
      {step === "recording" && (
        <View style={styles.composition}>
          <Animated.View
            style={[
              styles.audioMainCard,
              cardShadow,
              {
                backgroundColor: surfaceBg,
                borderColor: completed ? colors.success + "66" : colors.border,
                transform: [{ translateY: yA }],
              },
            ]}
          >
            {renderCheckPop()}
            <View style={styles.audioHead}>
              <View
                style={[
                  styles.microIconLg,
                  {
                    backgroundColor:
                      completed ? colors.successMuted : isGoogleDialer ? colors.warningMuted : accentSoft,
                  },
                ]}
              >
                <Mic
                  size={17}
                  color={completed ? colors.success : isGoogleDialer ? colors.warning : accent}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.audioTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                  call_2026_connected.m4a
                </Text>
                <Text style={[styles.audioSub, { color: colors.textMuted }]}>
                  {completed
                    ? "Folder linked · auto-matching"
                    : isGoogleDialer
                    ? "Custom folder / 3rd-party recorder"
                    : "Auto-matched after every call"}
                </Text>
              </View>
            </View>

            <View style={styles.waveRow}>
              {WAVE_BARS.map((h, i) => (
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
              <View
                style={[
                  styles.livePill,
                  { backgroundColor: completed ? colors.successMuted : accentSoft },
                ]}
              >
                <Check size={10} color={completed ? colors.success : accent} />
                <Text
                  style={[
                    styles.livePillText,
                    { color: completed ? colors.success : accent },
                  ]}
                >
                  {completed ? "FOLDER LINKED" : "CLOUD READY"}
                </Text>
              </View>
            </View>
          </Animated.View>
        </View>
      )}

      {/* Step 4: Caller ID Overlay — Minimal Phone + Pop-Out Lead Card */}
      {step === "overlay" && (
        <View style={styles.composition}>
          <View
            style={[
              styles.phoneOutline,
              { backgroundColor: backSurfaceBg, borderColor: colors.borderStrong },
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
              {
                backgroundColor: surfaceBg,
                borderColor: accent,
                transform: [{ translateY: yA }],
              },
            ]}
          >
            {renderCheckPop()}
            <View style={styles.callerTop}>
              <View style={[styles.avatarCircle, { backgroundColor: accentSoft }]}>
                <Text style={[styles.avatarText, { color: accent }]}>AS</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.callerName, { color: colors.textPrimary }]}>Aarav Sharma</Text>
                <Text style={[styles.callerMeta, { color: colors.textMuted }]}>
                  LD-1042 · B.Tech Lead
                </Text>
              </View>
              <View style={[styles.livePill, { backgroundColor: colors.brandMuted }]}>
                <Text style={[styles.livePillText, { color: colors.brand }]}>HOT</Text>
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
              {
                backgroundColor: surfaceBg,
                borderColor: completed ? colors.success + "66" : accent + "50",
                transform: [{ translateY: yA }],
              },
            ]}
          >
            {renderCheckPop()}
            <View style={[styles.centerBadge, { backgroundColor: accentSoft }]}>
              <BatteryCharging size={28} color={accent} />
            </View>
            <Text style={[styles.mainCardTitle, { color: colors.textPrimary }]}>
              {completed ? "Unrestricted" : "Stay Awake"}
            </Text>
            <View style={styles.metaRow}>
              <View style={[styles.liveDot, { backgroundColor: accent }]} />
              <Text style={[styles.mainCardSub, { color: colors.textMuted }]}>
                {completed ? "Sync & alerts active 24/7" : "Exempt from battery saver"}
              </Text>
            </View>
            <View style={[styles.statusBarTrack, { backgroundColor: colors.cardMuted }]}>
              <View
                style={[
                  styles.statusBarFill,
                  { backgroundColor: accent, width: completed ? "100%" : "64%" },
                ]}
              />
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
              { backgroundColor: backSurfaceBg, borderColor: colors.border, transform: [{ translateY: yB }] },
            ]}
          >
            <Text style={[styles.serverBackText, { color: colors.textMuted }]}>
              dreamdesk.assistt.in
            </Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.serverFrontCard,
              cardShadow,
              {
                backgroundColor: surfaceBg,
                borderColor: completed ? colors.success + "66" : accent + "66",
                transform: [{ translateY: yA }],
              },
            ]}
          >
            {renderCheckPop()}
            <View style={[styles.microIconLg, { backgroundColor: accentSoft }]}>
              <Globe size={18} color={accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.audioTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                {displayHost}
              </Text>
              <View style={styles.metaRow}>
                <View
                  style={[
                    styles.liveDot,
                    { backgroundColor: completed ? colors.success : colors.brand },
                  ]}
                />
                <Text style={[styles.audioSub, { color: colors.textMuted }]}>
                  {completed ? "HTTPS · Background sync live" : "HTTPS · Ready to connect"}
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
    height: 186,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  glowRing: {
    position: "absolute",
    width: 146,
    height: 146,
    borderRadius: 73,
    borderWidth: 1,
  },
  arcSvg: {
    position: "absolute",
  },
  composition: {
    width: "100%",
    maxWidth: 312,
    height: 170,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  checkPopBadge: {
    position: "absolute",
    top: -10,
    right: -10,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
  },
  mainCard: {
    width: 212,
    borderRadius: 22,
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
    left: 0,
    top: 22,
    zIndex: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 5,
    paddingHorizontal: 9,
  },
  chipFloatTopRight: {
    position: "absolute",
    right: 6,
    top: 10,
    zIndex: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 5,
    paddingHorizontal: 9,
  },
  chipFloatRight: {
    position: "absolute",
    right: 0,
    bottom: 20,
    zIndex: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 5,
    paddingHorizontal: 9,
  },
  chipText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  microIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  microIconLg: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  simCardBack: {
    position: "absolute",
    left: 42,
    top: 26,
    width: 146,
    height: 112,
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    justifyContent: "space-between",
  },
  simCardFront: {
    position: "absolute",
    right: 38,
    bottom: 18,
    width: 168,
    height: 122,
    borderRadius: 18,
    borderWidth: 1.8,
    padding: 13,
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
    width: 36,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.2,
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  simChipLine: {
    height: 1.5,
    width: "100%",
    borderRadius: 1,
  },
  simFoot: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  simFootStrong: {
    fontSize: 11.5,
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
    width: 274,
    borderRadius: 22,
    borderWidth: 1.4,
    padding: 15,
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
    height: 34,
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
    height: 154,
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
    width: 260,
    borderRadius: 18,
    borderWidth: 1.6,
    padding: 12,
    gap: 8,
    top: 38,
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
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 1,
  },
  serverBackCard: {
    position: "absolute",
    top: 28,
    width: 214,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: "center",
  },
  serverBackText: {
    fontSize: 11,
    fontWeight: "600",
  },
  serverFrontCard: {
    width: 264,
    borderRadius: 20,
    borderWidth: 1.6,
    padding: 15,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 22,
    zIndex: 3,
  },
});
