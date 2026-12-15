$ErrorActionPreference = 'Stop'

$root = (Get-Location).Path
if ($root -ne 'D:\Projects\lumo') {
    throw 'Run this script from D:\Projects\lumo.'
}

$files = @(
    'components\VoiceMessageBubble.tsx',
    'components\VoiceMessageRecorderButton.tsx',
    'app\chat\chat-screen.tsx',
    'components\ProfileView.tsx',
    'app.json',
    'package.json',
    'package-lock.json'
)
foreach ($relative in $files) {
    if (-not (Test-Path -LiteralPath (Join-Path $root $relative))) {
        throw "Missing expected project file: $relative"
    }
}

$backupDir = Join-Path $root ('voice-qr-backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $backupDir | Out-Null
foreach ($relative in $files) {
    $destination = Join-Path $backupDir $relative
    New-Item -ItemType Directory -Path (Split-Path $destination -Parent) -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $root $relative) -Destination $destination -Force
}

$env:TEMP = 'D:\LumoTemp'
$env:TMP = 'D:\LumoTemp'
$env:TMPDIR = 'D:\LumoTemp'

Write-Host 'Installing Expo Camera and QR dependencies...' -ForegroundColor Cyan
npx expo install expo-camera react-native-svg
if ($LASTEXITCODE -ne 0) { throw 'expo install failed. Source files have not been changed.' }
npm install react-native-qrcode-svg --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw 'QR package install failed. Source files have not been changed.' }

function Replace-Exact {
    param(
        [string]$Path,
        [string]$Old,
        [string]$New,
        [int]$Expected = 1
    )
    $content = [System.IO.File]::ReadAllText($Path)
    $count = 0
    $start = 0
    while (($index = $content.IndexOf($Old, $start, [System.StringComparison]::Ordinal)) -ge 0) {
        $count++
        $start = $index + $Old.Length
    }
    if ($count -ne $Expected) {
        throw "Expected $Expected match(es) in $Path, found $count. Backup: $backupDir"
    }
    $content = $content.Replace($Old, $New)
    [System.IO.File]::WriteAllText($Path, $content, (New-Object System.Text.UTF8Encoding($false)))
}

function Write-Utf8 {
    param([string]$Path, [string]$Content)
    [System.IO.File]::WriteAllText($Path, $Content, (New-Object System.Text.UTF8Encoding($false)))
}

try {
    # Voice playback: add 1x / 1.5x / 2x speed and tap-to-seek waveform.
    $bubble = @'
import React, { useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from "expo-audio";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../lib/theme";

type Props = {
  uri?: string | null;
  mine?: boolean;
  onDownload?: () => void;
};

const WAVEFORM = [5, 10, 7, 15, 9, 18, 11, 7, 14, 19, 8, 13, 6, 17, 10, 7, 15, 11, 5, 13, 8, 16, 9, 6];
const SPEEDS = [1, 1.5, 2] as const;

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export default function VoiceMessageBubble({ uri, mine = false, onDownload }: Props) {
  const player = useAudioPlayer(uri || null, {
    updateInterval: 250,
    downloadFirst: true,
  });
  const status = useAudioPlayerStatus(player);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const waveformWidth = useRef(1);
  const duration = Number.isFinite(status.duration) ? status.duration : 0;
  const currentTime = Number.isFinite(status.currentTime) ? status.currentTime : 0;
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const accent = mine ? colors.bg : colors.lime;
  const primary = mine ? colors.bg : colors.text;
  const muted = mine ? "rgba(9,12,18,0.62)" : colors.muted;

  const togglePlayback = async () => {
    if (!uri) return;
    try {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        shouldRouteThroughEarpiece: false,
        interruptionMode: "doNotMix",
      });
      if (status.error) {
        Alert.alert("Audio playback failed", status.error);
        return;
      }
      if (status.playing) {
        player.pause();
        return;
      }
      if (duration > 0 && currentTime >= duration - 0.15) await player.seekTo(0);
      player.play();
    } catch (error) {
      Alert.alert(
        "Audio playback failed",
        error instanceof Error ? error.message : "Lumo could not play this voice message.",
      );
    }
  };

  const changeSpeed = () => {
    const currentIndex = SPEEDS.indexOf(speed);
    const next = SPEEDS[(currentIndex + 1) % SPEEDS.length];
    setSpeed(next);
    player.playbackRate = next;
  };

  const seekWaveform = (event: { nativeEvent: { locationX: number } }) => {
    if (duration <= 0) return;
    const ratio = Math.max(0, Math.min(1, event.nativeEvent.locationX / waveformWidth.current));
    void player.seekTo(ratio * duration);
  };

  return (
    <View style={[styles.card, { backgroundColor: mine ? colors.lime : colors.surfaceRaised, borderColor: mine ? colors.lime : colors.border }]}>
      <Pressable
        onPress={() => void togglePlayback()}
        disabled={!uri}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? "Pause voice message" : "Play voice message"}
        style={({ pressed }) => [styles.playButton, { backgroundColor: mine ? "rgba(9,12,18,0.12)" : colors.surface }, pressed && styles.pressed]}
      >
        <Ionicons name={status.playing ? "pause" : "play"} size={20} color={accent} />
      </Pressable>

      <View style={styles.track}>
        <Pressable
          style={styles.waveform}
          onLayout={(event: LayoutChangeEvent) => { waveformWidth.current = event.nativeEvent.layout.width || 1; }}
          onPress={seekWaveform}
          accessibilityRole="adjustable"
          accessibilityLabel="Voice message progress"
        >
          {WAVEFORM.map((height, index) => (
            <View
              key={index}
              style={[
                styles.bar,
                {
                  height,
                  backgroundColor: index / WAVEFORM.length <= progress ? primary : muted,
                  opacity: index / WAVEFORM.length <= progress ? 0.95 : 0.58,
                },
              ]}
            />
          ))}
        </Pressable>
        <View style={styles.meta}>
          <Text style={[styles.label, { color: primary }]} numberOfLines={1}>
            {status.error ? "Audio unavailable" : status.isLoaded ? "Voice message" : "Loading audio…"}
          </Text>
          <Text style={[styles.duration, { color: muted }]}>
            {formatDuration(currentTime)} / {formatDuration(duration)}
          </Text>
        </View>
      </View>

      <Pressable
        onPress={changeSpeed}
        hitSlop={7}
        accessibilityRole="button"
        accessibilityLabel={`Playback speed ${speed} times. Change speed.`}
        style={({ pressed }) => [styles.speedButton, pressed && styles.pressed]}
      >
        <Text style={[styles.speedText, { color: primary }]}>{speed}×</Text>
      </Pressable>

      {onDownload && (
        <Pressable
          onPress={onDownload}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Download audio attachment"
          style={styles.downloadButton}
        >
          <Ionicons name="download-outline" size={17} color={primary} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 286,
    maxWidth: "100%",
    minHeight: 66,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 16,
    borderWidth: 1,
  },
  playButton: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  track: { flex: 1, minWidth: 0, gap: 7 },
  waveform: { height: 22, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 3 },
  bar: { flex: 1, minWidth: 2, maxWidth: 4, borderRadius: 3 },
  meta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 5 },
  label: { flex: 1, minWidth: 0, fontSize: 10, fontWeight: "700" },
  duration: { fontSize: 9, fontWeight: "600", fontVariant: ["tabular-nums"] },
  speedButton: { minWidth: 34, height: 31, paddingHorizontal: 4, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(120,130,140,0.12)" },
  speedText: { fontSize: 11, fontWeight: "800", fontVariant: ["tabular-nums"] },
  downloadButton: { width: 22, height: 32, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.78, transform: [{ scale: 0.97 }] },
});
'@
    Write-Utf8 -Path (Join-Path $root 'components\VoiceMessageBubble.tsx') -Content $bubble

    # Recorder now stops into a local preview. Audio is uploaded only after Send is pressed.
    $recorder = @'
import React, { useRef, useState } from "react";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Ionicons } from "@expo/vector-icons";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "../lib/theme";

const MAX_RECORDING_SECONDS = 60;
const MIN_RECORDING_MS = 650;
type Preview = { uri: string; durationMs: number };

type Props = {
  disabled?: boolean;
  onSend: (uri: string, durationMs: number) => Promise<boolean>;
};

function formatDuration(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function VoiceMessagePreview({
  uri,
  durationMs,
  disabled,
  onCancel,
  onSend,
}: {
  uri: string;
  durationMs: number;
  disabled: boolean;
  onCancel: () => void;
  onSend: (uri: string, durationMs: number) => Promise<boolean>;
}) {
  const player = useAudioPlayer(uri, { updateInterval: 200 });
  const status = useAudioPlayerStatus(player);
  const [sending, setSending] = useState(false);
  const currentMs = Math.max(0, Math.min(durationMs, Math.round((status.currentTime || 0) * 1000)));

  const togglePreview = async () => {
    try {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        shouldRouteThroughEarpiece: false,
        interruptionMode: "doNotMix",
      });
      if (status.playing) {
        player.pause();
      } else {
        if (status.duration > 0 && status.currentTime >= status.duration - 0.1) await player.seekTo(0);
        player.play();
      }
    } catch (error) {
      Alert.alert("Preview unavailable", error instanceof Error ? error.message : "Could not play this recording.");
    }
  };

  const sendPreview = async () => {
    if (disabled || sending) return;
    setSending(true);
    try {
      const sent = await onSend(uri, durationMs);
      if (sent) onCancel();
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.previewWrap}>
      <Pressable
        onPress={() => void togglePreview()}
        disabled={disabled || sending}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? "Pause voice preview" : "Play voice preview"}
        style={({ pressed }) => [styles.previewPlay, pressed && styles.buttonPressed]}
      >
        <Ionicons name={status.playing ? "pause" : "play"} size={17} color={colors.lime} />
      </Pressable>
      <View style={styles.previewInfo}>
        <View style={styles.previewWave}>
          {[7, 12, 9, 17, 11, 20, 13, 8, 16, 10, 18, 7].map((height, index) => (
            <View key={index} style={[styles.previewBar, { height, opacity: index / 12 <= (durationMs ? currentMs / durationMs : 0) ? 1 : 0.42 }]} />
          ))}
        </View>
        <Text style={styles.previewDuration}>{formatDuration(currentMs)} / {formatDuration(durationMs)} · Preview</Text>
      </View>
      <Pressable
        onPress={onCancel}
        disabled={sending}
        hitSlop={7}
        accessibilityRole="button"
        accessibilityLabel="Discard voice recording"
        style={({ pressed }) => [styles.previewAction, pressed && styles.buttonPressed]}
      >
        <Ionicons name="close" size={17} color={colors.muted} />
      </Pressable>
      <Pressable
        onPress={() => void sendPreview()}
        disabled={disabled || sending}
        accessibilityRole="button"
        accessibilityLabel="Send voice message"
        style={({ pressed }) => [styles.previewSend, (disabled || sending) && styles.buttonDisabled, pressed && styles.buttonPressed]}
      >
        <Ionicons name={sending ? "time-outline" : "arrow-up"} size={18} color={colors.bg} />
      </Pressable>
    </View>
  );
}

export default function VoiceMessageRecorderButton({ disabled = false, onSend }: Props) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 200);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const recordingRef = useRef(false);
  const startedAtRef = useRef(0);

  const startRecording = async () => {
    if (disabled || busy || preview || recordingRef.current) return;
    setBusy(true);
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "Microphone permission needed",
          "Allow Lumo to use your microphone in Android Settings to record voice messages.",
        );
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record({ forDuration: MAX_RECORDING_SECONDS });
      startedAtRef.current = Date.now();
      recordingRef.current = true;
      setRecording(true);
    } catch (error) {
      try { await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }); } catch {}
      Alert.alert("Recording failed", error instanceof Error ? error.message : "Lumo could not start the microphone.");
    } finally {
      setBusy(false);
    }
  };

  const finishRecording = async (cancel = false) => {
    if (!recordingRef.current || busy) return;
    recordingRef.current = false;
    setRecording(false);
    setBusy(true);
    const elapsedMs = Math.min(Date.now() - startedAtRef.current, MAX_RECORDING_SECONDS * 1000);
    try {
      await recorder.stop();
      const uri = recorder.uri;
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (cancel || elapsedMs < MIN_RECORDING_MS || !uri) return;
      setPreview({ uri, durationMs: elapsedMs });
    } catch (error) {
      Alert.alert("Recording failed", error instanceof Error ? error.message : "Lumo could not finish the recording.");
    } finally {
      setBusy(false);
    }
  };

  if (preview) {
    return (
      <VoiceMessagePreview
        uri={preview.uri}
        durationMs={preview.durationMs}
        disabled={disabled || busy}
        onCancel={() => setPreview(null)}
        onSend={onSend}
      />
    );
  }

  return (
    <View style={[styles.wrap, recording && styles.wrapRecording]}>
      {recording ? (
        <>
          <Pressable onPress={() => void finishRecording(true)} disabled={busy} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cancel voice recording" style={({ pressed }) => [styles.cancelButton, pressed && styles.buttonPressed]}>
            <Ionicons name="close" size={18} color={colors.text} />
          </Pressable>
          <View pointerEvents="none" style={styles.recordingHint}>
            <View style={styles.recordingDot} />
            <Text style={styles.recordingHintText}>{formatDuration(recorderState.durationMillis)} · tap to preview</Text>
          </View>
          <Pressable onPress={() => void finishRecording(false)} disabled={busy} accessibilityRole="button" accessibilityLabel="Stop and preview voice message" style={({ pressed }) => [styles.button, styles.buttonRecording, pressed && styles.buttonPressed]}>
            <Ionicons name="checkmark" size={21} color={colors.bg} />
          </Pressable>
        </>
      ) : (
        <Pressable
          onPress={() => void startRecording()}
          disabled={disabled || busy}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Start voice recording"
          accessibilityHint="Tap once to start recording, then stop to preview before sending. Maximum 60 seconds."
          style={({ pressed }) => [styles.button, (disabled || busy) && styles.buttonDisabled, pressed && styles.buttonPressed]}
        >
          <Ionicons name={busy ? "time-outline" : "mic"} size={21} color={busy ? colors.muted : colors.lime} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: 44, height: 44, alignItems: "center", justifyContent: "center", position: "relative" },
  wrapRecording: { width: 90, flexDirection: "row", gap: 6 },
  button: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  buttonRecording: { backgroundColor: colors.lime, borderColor: colors.lime },
  buttonDisabled: { opacity: 0.45 },
  buttonPressed: { opacity: 0.78, transform: [{ scale: 0.96 }] },
  cancelButton: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  recordingHint: { position: "absolute", right: 0, bottom: 50, flexDirection: "row", alignItems: "center", gap: 7, minWidth: 154, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 12, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, zIndex: 20 },
  recordingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#E34858" },
  recordingHintText: { color: colors.text, fontSize: 10, fontWeight: "700" },
  previewWrap: { width: 184, maxWidth: 184, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 5, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised },
  previewPlay: { width: 30, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  previewInfo: { flex: 1, minWidth: 0, gap: 3 },
  previewWave: { height: 20, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 2 },
  previewBar: { flex: 1, minWidth: 2, borderRadius: 2, backgroundColor: colors.lime },
  previewDuration: { color: colors.muted, fontSize: 8, fontWeight: "700", fontVariant: ["tabular-nums"] },
  previewAction: { width: 26, height: 32, alignItems: "center", justifyContent: "center" },
  previewSend: { width: 31, height: 31, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: colors.lime },
});
'@
    Write-Utf8 -Path (Join-Path $root 'components\VoiceMessageRecorderButton.tsx') -Content $recorder

    # Voice upload now reports success so the preview remains available after failed sends.
    $chatPath = Join-Path $root 'app\chat\chat-screen.tsx'
    Replace-Exact $chatPath '    async (uri: string, durationMs: number) => {' '    async (uri: string, durationMs: number): Promise<boolean> => {'
    Replace-Exact $chatPath '        durationMs < 650
      ) return;' '        durationMs < 650
      ) return false;'
    Replace-Exact $chatPath '        );
        return;
      }

      setSending(true);
      setErrorText(null);
      let uploadedPath: string | null = null;

      try {' '        );
        return false;
      }

      setSending(true);
      setErrorText(null);
      let uploadedPath: string | null = null;

      try {'
    Replace-Exact $chatPath '        setShowStickerPanel(false);
        listRef.current?.scrollToOffset({ offset: 0, animated: true });
        Keyboard.dismiss();
      } catch (error) {
        console.error("LUMO VOICE SEND ERROR:", error);' '        setShowStickerPanel(false);
        listRef.current?.scrollToOffset({ offset: 0, animated: true });
        Keyboard.dismiss();
        return true;
      } catch (error) {
        console.error("LUMO VOICE SEND ERROR:", error);'
    Replace-Exact $chatPath '            : "Check your connection and try again.",
        );
      } finally {
        setSending(false);
      }
    },
    [chatFeaturesAvailable, chatFileNamesAvailable, me, otherId, replyTo],' '            : "Check your connection and try again.",
        );
        return false;
      } finally {
        setSending(false);
      }
    },
    [chatFeaturesAvailable, chatFileNamesAvailable, me, otherId, replyTo],'

    # Profile QR: show a code for the currently viewed profile and open scanner from the modal.
    $profilePath = Join-Path $root 'components\ProfileView.tsx'
    Replace-Exact $profilePath 'import Avatar from "./Avatar";' 'import Avatar from "./Avatar";
import QRCode from "react-native-qrcode-svg";'
    Replace-Exact $profilePath '  const [bioExpanded, setBioExpanded] = useState(false);' '  const [bioExpanded, setBioExpanded] = useState(false);
  const [profileQrVisible, setProfileQrVisible] = useState(false);'

    $desktopShareStart = @'
            <Pressable
              style={lumoStyles.desktopIconAction}
              onPress={() => void Share.share({
                message: `Check out @${profile?.username ?? "user"} on Lumo!`,
              })}
'@
    $desktopQr = @'
            <Pressable
              style={lumoStyles.desktopIconAction}
              onPress={() => setProfileQrVisible(true)}
              accessibilityRole="button"
              accessibilityLabel="Show profile QR code"
            >
              <Ionicons name="qr-code-outline" size={18} color={C.text} />
            </Pressable>
            <Pressable
              style={lumoStyles.desktopIconAction}
              onPress={() => void Share.share({
                message: `Check out @${profile?.username ?? "user"} on Lumo!`,
              })}
'@
    Replace-Exact $profilePath $desktopShareStart $desktopQr 1

    $mobileShare = @'
            <Pressable
              style={lumoStyles.iconBtn}
              onPress={() => {
                void Share.share({
                  message: `Check out @${profile?.username ?? "user"} on Lumo!`,
                });
              }}
              hitSlop={6}
            >
              <Ionicons name="share-outline" size={18} color={C.text} />
            </Pressable>
'@
    $mobileQr = @'
            <Pressable
              style={lumoStyles.iconBtn}
              onPress={() => setProfileQrVisible(true)}
              accessibilityRole="button"
              accessibilityLabel="Show profile QR code"
              hitSlop={6}
            >
              <Ionicons name="qr-code-outline" size={18} color={C.text} />
            </Pressable>
            <Pressable
              style={lumoStyles.iconBtn}
              onPress={() => {
                void Share.share({
                  message: `Check out @${profile?.username ?? "user"} on Lumo!`,
                });
              }}
              hitSlop={6}
            >
              <Ionicons name="share-outline" size={18} color={C.text} />
            </Pressable>
'@
    Replace-Exact $profilePath $mobileShare $mobileQr 2

    $qrModal = @'
      <Modal
        visible={profileQrVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setProfileQrVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: C.overlay, alignItems: "center", justifyContent: "center", padding: 20 }}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setProfileQrVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Close profile QR code"
          />
          <View style={{ width: "100%", maxWidth: 360, alignItems: "center", padding: 22, borderRadius: 26, borderWidth: 1, borderColor: C.border, backgroundColor: C.panel, gap: 14 }}>
            <View style={{ width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ color: C.text, fontSize: 17, fontWeight: "800" }}>LUMO PROFILE</Text>
              <Pressable onPress={() => setProfileQrVisible(false)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={21} color={C.muted} />
              </Pressable>
            </View>
            <Text style={{ color: C.muted, fontSize: 13 }}>@{profile?.username ?? "user"}</Text>
            <View style={{ padding: 14, borderRadius: 18, backgroundColor: "#FFFFFF" }}>
              <QRCode value={`lumo://user/${userId}`} size={216} color="#090C12" backgroundColor="#FFFFFF" ecl="H" />
            </View>
            <Text style={{ color: C.muted, fontSize: 11, textAlign: "center", lineHeight: 17 }}>
              Scan this code with Lumo to open this profile.
            </Text>
            <View style={{ width: "100%", flexDirection: "row", gap: 9 }}>
              <Pressable
                onPress={() => {
                  setProfileQrVisible(false);
                  router.push("/scan-qr");
                }}
                style={{ flex: 1, minHeight: 44, borderRadius: 13, backgroundColor: C.lime, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 7 }}
                accessibilityRole="button"
              >
                <Ionicons name="scan-outline" size={17} color={C.bg} />
                <Text style={{ color: C.bg, fontSize: 12, fontWeight: "800" }}>SCAN QR</Text>
              </Pressable>
              <Pressable
                onPress={() => void Share.share({ message: `lumo://user/${userId}` })}
                style={{ width: 48, minHeight: 44, borderRadius: 13, borderWidth: 1, borderColor: C.border, backgroundColor: C.panel2, alignItems: "center", justifyContent: "center" }}
                accessibilityRole="button"
                accessibilityLabel="Share profile link"
              >
                <Ionicons name="share-outline" size={18} color={C.text} />
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <UniversalForwardModal visible={!!forwardSource} userId={me} source={forwardSource} onClose={() => setForwardSource(null)} onSuccess={() => setForwardSource(null)} />
'@
    Replace-Exact $profilePath '      <UniversalForwardModal visible={!!forwardSource} userId={me} source={forwardSource} onClose={() => setForwardSource(null)} onSuccess={() => setForwardSource(null)} />' $qrModal

    # Camera-based QR scanner. Only valid LUMO profile IDs are accepted.
    $scanner = @'
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { colors } from "../lib/theme";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LUMO_WEB_HOST = "shvmrmuhammadumar-blip.github.io";

function getProfileId(raw: string): string | null {
  const appMatch = raw.trim().match(/^lumo:\/\/user\/([0-9a-f-]{36})\/?$/i);
  if (appMatch && UUID_PATTERN.test(appMatch[1])) return appMatch[1];

  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" || url.hostname.toLowerCase() !== LUMO_WEB_HOST) return null;
    const webMatch = url.pathname.match(/^\/user\/([0-9a-f-]{36})\/?$/i);
    return webMatch && UUID_PATTERN.test(webMatch[1]) ? webMatch[1] : null;
  } catch {
    return null;
  }
}

export default function ScanQrScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [errorText, setErrorText] = useState("");

  const handleBarcodeScanned = useCallback(({ data }: { data: string }) => {
    if (scanned) return;
    setScanned(true);
    const profileId = getProfileId(data);
    if (!profileId) {
      setErrorText("This QR code is not a valid LUMO profile.");
      return;
    }
    router.replace(`/user/${profileId}`);
  }, [router, scanned]);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>Scan profile QR</Text>
          <Text style={styles.subtitle}>Place a LUMO profile code inside the frame</Text>
        </View>
      </View>

      {!permission ? (
        <View style={styles.permissionState}><ActivityIndicator color={colors.lime} /></View>
      ) : !permission.granted ? (
        <View style={styles.permissionState}>
          <View style={styles.permissionIcon}><Ionicons name="camera-outline" size={28} color={colors.lime} /></View>
          <Text style={styles.permissionTitle}>Camera access needed</Text>
          <Text style={styles.permissionBody}>LUMO uses the camera only to scan profile QR codes.</Text>
          <Pressable onPress={() => void requestPermission()} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Allow camera</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.scannerContent}>
          <View style={styles.cameraFrame}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
            />
            <View pointerEvents="none" style={styles.scanFrame}>
              <View style={[styles.corner, styles.topLeft]} />
              <View style={[styles.corner, styles.topRight]} />
              <View style={[styles.corner, styles.bottomLeft]} />
              <View style={[styles.corner, styles.bottomRight]} />
            </View>
          </View>
          <Text style={styles.scanHint}>{errorText || "Scanning starts automatically when a QR code is detected."}</Text>
          {scanned && errorText ? (
            <Pressable onPress={() => { setErrorText(""); setScanned(false); }} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>Try again</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 28, gap: 24 },
  header: { flexDirection: "row", alignItems: "center", gap: 13 },
  backButton: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  headerCopy: { flex: 1, minWidth: 0, gap: 3 },
  title: { color: colors.text, fontSize: 19, fontWeight: "800" },
  subtitle: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  permissionState: { flex: 1, alignItems: "center", justifyContent: "center", gap: 13, paddingHorizontal: 20 },
  permissionIcon: { width: 64, height: 64, borderRadius: 20, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  permissionTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  permissionBody: { color: colors.muted, fontSize: 13, textAlign: "center", lineHeight: 20, maxWidth: 300 },
  scannerContent: { flex: 1, alignItems: "center", justifyContent: "center", gap: 18 },
  cameraFrame: { width: "100%", maxWidth: 360, aspectRatio: 1, borderRadius: 28, overflow: "hidden", backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  scanFrame: { ...StyleSheet.absoluteFillObject, margin: 38 },
  corner: { position: "absolute", width: 38, height: 38, borderColor: colors.lime },
  topLeft: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 12 },
  topRight: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 12 },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 12 },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 12 },
  scanHint: { color: colors.muted, fontSize: 12, textAlign: "center", lineHeight: 19, maxWidth: 320 },
  primaryButton: { minHeight: 44, paddingHorizontal: 20, borderRadius: 14, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center" },
  primaryButtonText: { color: colors.bg, fontSize: 13, fontWeight: "800" },
});
'@
    New-Item -ItemType Directory -Path (Join-Path $root 'app') -Force | Out-Null
    Write-Utf8 -Path (Join-Path $root 'app\scan-qr.tsx') -Content $scanner

    # Register Expo Camera permissions and QR scanning support.
    $appJsonPath = Join-Path $root 'app.json',
    'package.json',
    'package-lock.json'
    Replace-Exact $appJsonPath '      "expo-video",' @'
      "expo-video",
      [
        "expo-camera",
        {
          "cameraPermission": "Lumo uses your camera to scan profile QR codes.",
          "barcodeScannerEnabled": true
        }
      ],
'@

    Write-Host ''
    Write-Host 'Voice enhancements and Profile QR code/scanner were applied.' -ForegroundColor Green
    Write-Host "Backup: $backupDir"
    Write-Host ''
    Write-Host 'Next checks:'
    Write-Host '  npx tsc --noEmit'
    Write-Host '  npm test'
    Write-Host ''
    Write-Host 'Files changed:'
    Write-Host '  components/VoiceMessageBubble.tsx'
    Write-Host '  components/VoiceMessageRecorderButton.tsx'
    Write-Host '  app/chat/chat-screen.tsx'
    Write-Host '  components/ProfileView.tsx'
    Write-Host '  app/scan-qr.tsx (new)'
    Write-Host '  app.json'
}
catch {
    Write-Host 'Patch failed. Restoring source/config backups...' -ForegroundColor Yellow
    foreach ($relative in $files) {
        Copy-Item -LiteralPath (Join-Path $backupDir $relative) -Destination (Join-Path $root $relative) -Force
    }
    if (Test-Path -LiteralPath (Join-Path $root 'app\scan-qr.tsx')) {
        Remove-Item -LiteralPath (Join-Path $root 'app\scan-qr.tsx') -Force
    }
    throw
}
