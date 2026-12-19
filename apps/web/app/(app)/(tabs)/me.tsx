/**
 * Me: profile, the parent's quick-switch PIN, whether this is a shared
 * device, switching person, and signing out.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Modal, Switch, View } from "react-native";
import {
  AppText,
  Avatar,
  Button,
  Card,
  errorMessage,
  ErrorText,
  PinPad,
  Screen,
} from "@trevana/ui";
import { unregisterPush } from "../../../src/features/notifications/push";
import { useUnreadCount } from "../../../src/features/notifications/usePush";
import { VerifyEmailCard } from "../../../src/features/account/VerifyEmailCard";
import { InstallCard } from "../../../src/features/pwa/InstallCard";
import { useApi, useDeviceMode, useFamily, useSession } from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";

export default function Me() {
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { session, signOut } = useSession();
  const { familyId, membershipId, role, self, family } = useFamily();
  const { deviceMode, setDeviceMode } = useDeviceMode();
  const [choosingPin, setChoosingPin] = useState(false);
  const isParent = role === "PARENT";
  const unread = useUnreadCount();
  // Kid profiles without their own login have no password (the API says).
  const passwordStatus = useQuery({
    queryKey: ["passwordStatus"],
    queryFn: () => api.passwordStatus(),
  });

  const savePin = useMutation({
    mutationFn: (pin: string) => api.updateMember(familyId!, membershipId!, { pin }),
    onSuccess: () => {
      setChoosingPin(false);
      void queryClient.invalidateQueries({ queryKey: ["family", familyId] });
    },
  });

  return (
    <Screen>
      <Card style={{ flexDirection: "row", alignItems: "center", gap: spacing.lg }}>
        <Avatar
          name={session?.user.displayName ?? "?"}
          color={session?.user.avatarColor ?? colors.primary}
          size={56}
        />
        <View style={{ flex: 1, gap: spacing.xxs }}>
          <AppText variant="h2">{session?.user.displayName ?? ""}</AppText>
          <AppText color={colors.textMuted}>
            {`${isParent ? "Parent" : "Kid"} · ${family.data?.family.name ?? ""}`}
          </AppText>
          {session?.user.email && (
            <AppText variant="caption" color={colors.textMuted}>
              {session.user.email}
            </AppText>
          )}
        </View>
      </Card>

      <VerifyEmailCard />
      <InstallCard />

      {isParent && (
        <Card style={{ gap: spacing.md }}>
          <AppText variant="h2">Quick-switch PIN</AppText>
          <AppText color={colors.textMuted}>
            When a kid is using your phone or the family tablet, your PIN switches it back to you
            without typing your password.
          </AppText>
          <ErrorText message={errorMessage(savePin.error)} />
          <Button
            title={self?.hasPin ? "Change my PIN" : "Set my PIN"}
            variant="secondary"
            onPress={() => setChoosingPin(true)}
          />
        </Card>
      )}

      {isParent && (
        <Card style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <View style={{ flex: 1, gap: spacing.xxs }}>
            <AppText variant="bodyStrong">Shared family device</AppText>
            <AppText variant="caption" color={colors.textMuted}>
              Opens on "Who's using this?" and goes back there after 2 idle minutes. Turn on for a
              family tablet.
            </AppText>
          </View>
          <Switch
            accessibilityLabel="Shared family device"
            value={deviceMode === "shared"}
            onValueChange={(on) => void setDeviceMode(on ? "shared" : "personal")}
            trackColor={{ true: colors.primary, false: colors.border }}
          />
        </Card>
      )}

      <Button
        title={unread > 0 ? `Notifications (${unread} new)` : "Notifications"}
        variant="secondary"
        onPress={() => router.push("/notifications")}
      />
      <Button title="My progress" variant="secondary" onPress={() => router.push("/rewards")} />
      <Button title="Switch person" variant="secondary" onPress={() => router.push("/who")} />
      {session?.user.email && (
        <Button
          title="Send feedback"
          variant="secondary"
          onPress={() => router.push("/feedback")}
        />
      )}
      {passwordStatus.data?.hasPassword && (
        <Button
          title="Change password"
          variant="secondary"
          onPress={() => router.push("/password")}
        />
      )}
      <Button title="Privacy and terms" variant="ghost" onPress={() => router.push("/privacy")} />
      <Button
        title="Sign out"
        variant="ghost"
        onPress={() =>
          // Stop pushes to this phone first, while still signed in.
          void unregisterPush(api)
            .catch(() => undefined)
            .finally(() => void signOut().then(() => router.replace("/sign-in")))
        }
      />

      <Modal
        visible={choosingPin}
        transparent
        animationType="fade"
        onRequestClose={() => setChoosingPin(false)}
      >
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(15, 23, 42, 0.5)",
            padding: spacing.lg,
          }}
        >
          <Card style={{ gap: spacing.lg, alignItems: "center" }}>
            <AppText variant="h2">Choose a PIN</AppText>
            <AppText color={colors.textMuted}>4 to 6 digits. Don't use one your kids know.</AppText>
            <PinPad disabled={savePin.isPending} onSubmit={(pin) => savePin.mutate(pin)} />
            <Button title="Cancel" variant="ghost" onPress={() => setChoosingPin(false)} />
          </Card>
        </View>
      </Modal>
    </Screen>
  );
}
