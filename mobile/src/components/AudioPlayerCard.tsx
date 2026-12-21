import React, { useState, useEffect } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from "react-native";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useTheme } from "../context/ThemeContext";
import { MobileApiClient } from "../api/mobileApiClient";
import { Play, Pause, RotateCcw, RotateCw } from "lucide-react-native";

interface AudioPlayerCardProps {
  recordingUrl: string;
  compact?: boolean;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? "0" : ""}${rem}`;
}

const SPEEDS = [1, 1.5, 2];

function ActivePlayer({ uri, headers }: { uri: string; headers?: Record<string, string> }) {
  const { colors } = useTheme();
  const [speedIdx, setSpeedIdx] = useState(0);
  const player = useAudioPlayer({ uri, headers }, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    player.play();
  }, [player]);

  const progress =
    status.duration && status.duration > 0
      ? Math.min(1, Math.max(0, (status.currentTime || 0) / status.duration))
      : 0;

  const togglePlay = () => {
    if (status.playing) {
      player.pause();
    } else {
      player.play();
    }
  };

  const skip = (deltaSec: number) => {
    const next = Math.max(0, Math.min(status.duration || 0, (status.currentTime || 0) + deltaSec));
    void player.seekTo(next);
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(nextIdx);
    player.setPlaybackRate(SPEEDS[nextIdx]);
  };

  return (
    <View style={[styles.playerBox, { backgroundColor: colors.cardMuted, borderColor: colors.border }]}>
      <TouchableOpacity
        onPress={togglePlay}
        style={[styles.playCircle, { backgroundColor: colors.primary }]}
      >
        {!status.isLoaded ? (
          <ActivityIndicator size="small" color="#fff" />
        ) : status.playing ? (
          <Pause size={15} color="#fff" />
        ) : (
          <Play size={15} color="#fff" />
        )}
      </TouchableOpacity>

      <TouchableOpacity onPress={() => skip(-10)} style={styles.skipBtn}>
        <RotateCcw size={14} color={colors.textSecondary} />
      </TouchableOpacity>

      <View style={styles.trackCol}>
        <View style={[styles.trackBg, { backgroundColor: colors.borderStrong }]}>
          <View
            style={[
              styles.trackFill,
              { width: `${Math.round(progress * 100)}%`, backgroundColor: colors.primaryLight },
            ]}
          />
        </View>
        <View style={styles.timeRow}>
          <Text style={[styles.timeText, { color: colors.textMuted }]}>
            {formatSec(status.currentTime || 0)}
          </Text>
          <Text style={[styles.timeText, { color: colors.textMuted }]}>
            {formatSec(status.duration || 0)}
          </Text>
        </View>
      </View>

      <TouchableOpacity onPress={() => skip(10)} style={styles.skipBtn}>
        <RotateCw size={14} color={colors.textSecondary} />
      </TouchableOpacity>

      <TouchableOpacity
        onPress={cycleSpeed}
        style={[styles.speedBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
      >
        <Text style={[styles.speedText, { color: colors.textPrimary }]}>{SPEEDS[speedIdx]}x</Text>
      </TouchableOpacity>
    </View>
  );
}

export function AudioPlayerCard({ recordingUrl, compact = false }: AudioPlayerCardProps) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [resolvedUri, setResolvedUri] = useState<string | null>(null);
  const [authHeaders, setAuthHeaders] = useState<Record<string, string> | undefined>(undefined);

  const handleOpen = async () => {
    if (expanded) {
      setExpanded(false);
      return;
    }
    const [serverUrl, cookie] = await Promise.all([
      MobileApiClient.getServerUrl(),
      MobileApiClient.getSessionCookie(),
    ]);
    const fullUrl = /^https?:\/\//i.test(recordingUrl)
      ? recordingUrl
      : `${serverUrl}${recordingUrl.startsWith("/") ? "" : "/"}${recordingUrl}`;
    setResolvedUri(fullUrl);
    setAuthHeaders(cookie && fullUrl.startsWith(serverUrl) ? { Cookie: cookie } : undefined);
    setExpanded(true);
  };

  if (expanded && resolvedUri) {
    return <ActivePlayer uri={resolvedUri} headers={authHeaders} />;
  }

  return (
    <TouchableOpacity
      onPress={handleOpen}
      style={[
        styles.triggerBtn,
        compact ? { paddingVertical: 5, paddingHorizontal: 9 } : null,
        { backgroundColor: colors.primaryMuted, borderColor: colors.primary + "44" },
      ]}
    >
      <Play size={13} color={colors.primaryLight} />
      <Text style={[styles.triggerText, { color: colors.primaryLight }]}>Play Recording</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  triggerBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 6,
  },
  triggerText: { fontSize: 12, fontWeight: "700" },
  playerBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 7,
    marginTop: 6,
  },
  playCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  skipBtn: { padding: 4 },
  trackCol: { flex: 1, gap: 3 },
  trackBg: { height: 4, borderRadius: 2, overflow: "hidden" },
  trackFill: { height: 4, borderRadius: 2 },
  timeRow: { flexDirection: "row", justifyContent: "space-between" },
  timeText: { fontSize: 10, fontWeight: "600" },
  speedBtn: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  speedText: { fontSize: 11, fontWeight: "700" },
});
