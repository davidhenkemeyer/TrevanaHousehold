/**
 * Family: everyone in the family. Parents can add kid profiles, set PINs,
 * set up a kid's own phone (pairing code), give a kid their own login (login
 * code), make someone a parent or a kid, remove someone, invite another
 * parent, and hand this device to someone. The API enforces every rule (a
 * family always keeps a parent; only people with a login can be parents).
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Member } from "@trevana/contracts";
import type { AgeGroup } from "@trevana/domain";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Modal, View } from "react-native";
import { ChoiceChips, FieldLabel } from "../../../src/components/forms";
import { PinPad } from "../../../src/components/PinPad";
import { Screen, errorMessage } from "../../../src/components/Screen";
import {
  AppText,
  Avatar,
  Button,
  Card,
  Chip,
  ErrorText,
  TextField,
} from "../../../src/components/ui";
import { CapacitySheet } from "../../../src/features/family/CapacitySheet";
import { AGE_GROUP_OPTIONS } from "../../../src/features/setup/flow";
import { useRewards } from "../../../src/features/rewards/useRewards";
import { formatMinutes, weeklyTotal } from "../../../src/features/week/week";
import { useApi, useFamily } from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";
import { planHeadline } from "../../../src/features/pro/plan";
import { ProBadge, usePlan } from "../../../src/features/pro/ProBadge";

export default function Family() {
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { familyId, role, family, membershipId } = useFamily();
  const isParent = role === "PARENT";
  const rewards = useRewards();
  /** A member's balance in the family's currency, when the viewer may see it. */
  const balanceOf = (m: Member): string | undefined => {
    const row = rewards.summary.data?.members.find((r) => r.member.membershipId === m.id);
    return row && rewards.format ? rewards.format(row.balance) : undefined;
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["family", familyId] });

  const plan = usePlan();
  const kidCount = (family.data?.members ?? []).filter((m) => m.role === "CHILD").length;
  const kidsFull =
    plan !== undefined && plan.limits.maxKids !== null && kidCount >= plan.limits.maxKids;
  const [kidName, setKidName] = useState("");
  const [kidAge, setKidAge] = useState<AgeGroup>("KID");
  const [inviteEmail, setInviteEmail] = useState("");
  const [pinFor, setPinFor] = useState<Member | null>(null);
  const [capacityFor, setCapacityFor] = useState<Member | null>(null);
  const [pairing, setPairing] = useState<{
    kind: "phone" | "login";
    name: string;
    code: string;
    expiresAt: string;
  } | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);

  const addKid = useMutation({
    mutationFn: () => api.createChild(familyId!, { displayName: kidName.trim(), ageGroup: kidAge }),
    onSuccess: () => {
      setKidName("");
      void refresh();
    },
  });
  const setPin = useMutation({
    mutationFn: ({ member, pin }: { member: Member; pin: string }) =>
      api.updateMember(familyId!, member.id, { pin }),
    onSuccess: () => {
      setPinFor(null);
      void refresh();
    },
  });
  const setCapacity = useMutation({
    mutationFn: ({ member, capacity }: { member: Member; capacity: Member["capacity"] }) =>
      api.updateMember(familyId!, member.id, { capacity }),
    onSuccess: () => {
      setCapacityFor(null);
      void refresh();
      // New capacity re-plans untouched chores, so Today and the week view change too.
      for (const key of ["agenda", "weekLoad"]) {
        void queryClient.invalidateQueries({ queryKey: [key, familyId] });
      }
    },
  });
  const pairPhone = useMutation({
    mutationFn: (member: Member) => api.pairingCode(familyId!, member.id),
    onSuccess: (res, member) => setPairing({ kind: "phone", name: member.displayName, ...res }),
  });
  const makeLogin = useMutation({
    mutationFn: (member: Member) => api.loginCode(familyId!, member.id),
    onSuccess: (res, member) => setPairing({ kind: "login", name: member.displayName, ...res }),
  });
  const changeRole = useMutation({
    mutationFn: (member: Member) =>
      api.updateMember(familyId!, member.id, {
        role: member.role === "PARENT" ? "CHILD" : "PARENT",
      }),
    onSuccess: () => void refresh(),
  });
  const remove = useMutation({
    mutationFn: (member: Member) => api.removeMember(familyId!, member.id),
    onSuccess: () => {
      setRemoving(null);
      void refresh();
      // Their untouched chores were handed to others.
      for (const key of ["agenda", "weekLoad"]) {
        void queryClient.invalidateQueries({ queryKey: [key, familyId] });
      }
    },
  });
  const invite = useMutation({
    mutationFn: () => api.invite(familyId!, { email: inviteEmail.trim(), role: "PARENT" }),
    onSuccess: () => setInviteEmail(""),
  });

  return (
    <Screen>
      <AppText variant="h1" accessibilityRole="header">
        {family.data?.family.name ?? "Family"}
      </AppText>
      <ErrorText
        message={errorMessage(
          family.error ?? setPin.error ?? pairPhone.error ?? makeLogin.error ?? changeRole.error,
        )}
      />

      {(family.data?.members ?? []).map((m) => (
        <Card key={m.id} style={{ gap: spacing.md }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
            <Avatar name={m.displayName} color={m.avatarColor} />
            <View style={{ flex: 1, gap: spacing.xxs }}>
              <AppText variant="bodyStrong">
                {m.id === membershipId ? `${m.displayName} (you)` : m.displayName}
              </AppText>
              <View style={{ flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" }}>
                <Chip label={m.role === "PARENT" ? "PARENT" : "KID"} />
                {m.hasPin && <Chip label="PIN SET" color={colors.success} />}
                <Chip label={`${formatMinutes(weeklyTotal(m.capacity))}/WEEK`} />
                {balanceOf(m) !== undefined && (
                  <Chip label={balanceOf(m)!} color={colors.success} />
                )}
              </View>
            </View>
          </View>
          {isParent && rewards.enabled && (
            <Button
              title="Rewards"
              variant="ghost"
              accessibilityLabel={`Rewards for ${m.displayName}`}
              onPress={() => router.push({ pathname: "/rewards", params: { member: m.id } })}
              style={{ alignSelf: "flex-start" }}
            />
          )}
          {isParent && (
            <Button
              title="Daily time"
              variant="ghost"
              accessibilityLabel={`Daily time for ${m.displayName}`}
              onPress={() => {
                setCapacity.reset();
                setCapacityFor(m);
              }}
              style={{ alignSelf: "flex-start" }}
            />
          )}
          {isParent && m.role === "CHILD" && (
            <View style={{ flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" }}>
              <Button
                title="Set up their phone"
                variant="secondary"
                onPress={() => pairPhone.mutate(m)}
                loading={pairPhone.isPending && pairPhone.variables?.id === m.id}
              />
              <Button
                title={m.hasPin ? "Change PIN" : "Set a PIN"}
                variant="ghost"
                onPress={() => setPinFor(m)}
              />
            </View>
          )}
          {isParent && m.id !== membershipId && (
            <View style={{ flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" }}>
              {m.role === "CHILD" && !m.hasLogin && (
                <Button
                  title="Give them their own login"
                  variant="ghost"
                  accessibilityLabel={`Give ${m.displayName} their own login`}
                  onPress={() => makeLogin.mutate(m)}
                  loading={makeLogin.isPending && makeLogin.variables?.id === m.id}
                />
              )}
              {(m.role === "PARENT" || m.hasLogin) && (
                <Button
                  title={m.role === "PARENT" ? "Make a kid" : "Make a parent"}
                  variant="ghost"
                  accessibilityLabel={`${m.role === "PARENT" ? "Make a kid" : "Make a parent"}: ${m.displayName}`}
                  onPress={() => changeRole.mutate(m)}
                  loading={changeRole.isPending && changeRole.variables?.id === m.id}
                />
              )}
              <Button
                title="Remove"
                variant="ghost"
                accessibilityLabel={`Remove ${m.displayName} from the family`}
                onPress={() => {
                  remove.reset();
                  setRemoving(m);
                }}
              />
            </View>
          )}
        </Card>
      ))}

      {isParent && (
        <Button
          title="Rewards settings"
          variant="secondary"
          onPress={() => router.push("/rewards-settings")}
        />
      )}
      <Button
        title="Hand this device to someone"
        variant="secondary"
        onPress={() => router.push("/who")}
      />

      {isParent && (
        <>
          {plan && (
            <Card style={{ gap: spacing.sm }}>
              <AppText variant="caption" color={colors.textMuted}>
                Your plan
              </AppText>
              <AppText variant="h2">{planHeadline(plan, new Date())}</AppText>
              <Button
                title={plan.reason === "SUBSCRIPTION" ? "Manage Pro" : "See Trevana Pro"}
                variant="secondary"
                onPress={() => router.push("/pro")}
              />
            </Card>
          )}
          <Card style={{ gap: spacing.md }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <AppText variant="h2">Add a kid</AppText>
              {kidsFull && <ProBadge feature="extraMembers" />}
            </View>
            {kidsFull && (
              <AppText color={colors.textMuted}>
                Basic includes up to {plan?.limits.maxKids} kids. Trevana Pro has room for more.
              </AppText>
            )}
            <AppText color={colors.textMuted}>
              Kids don't need an email. They can use this device, or their own phone with a setup
              code.
            </AppText>
            <TextField label="Name" value={kidName} onChangeText={setKidName} />
            <FieldLabel>Age</FieldLabel>
            <ChoiceChips options={AGE_GROUP_OPTIONS} value={kidAge} onChange={setKidAge} />
            <ErrorText message={errorMessage(addKid.error)} />
            <Button
              title="Add kid"
              onPress={() => addKid.mutate()}
              loading={addKid.isPending}
              disabled={!kidName.trim()}
            />
          </Card>

          <Card style={{ gap: spacing.md }}>
            <AppText variant="h2">Invite another parent</AppText>
            <TextField
              label="Their email"
              value={inviteEmail}
              onChangeText={setInviteEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              inputMode="email"
            />
            <ErrorText message={errorMessage(invite.error)} />
            {invite.data && (
              <View style={{ gap: spacing.xs }}>
                <AppText variant="caption" color={colors.textMuted}>
                  {`Invite created for ${invite.data.invite.email}. Until email sending exists, share this code with them:`}
                </AppText>
                <AppText variant="mono" selectable>
                  {invite.data.token}
                </AppText>
              </View>
            )}
            <Button
              title="Create invite"
              variant="secondary"
              onPress={() => invite.mutate()}
              loading={invite.isPending}
              disabled={!inviteEmail.includes("@")}
            />
          </Card>
        </>
      )}

      <CapacitySheet
        member={capacityFor}
        saving={setCapacity.isPending}
        error={errorMessage(setCapacity.error)}
        onSave={(capacity) => capacityFor && setCapacity.mutate({ member: capacityFor, capacity })}
        onClose={() => setCapacityFor(null)}
      />

      <Modal
        visible={pinFor !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPinFor(null)}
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
            <AppText variant="h2">{`New PIN for ${pinFor?.displayName ?? ""}`}</AppText>
            <AppText color={colors.textMuted}>4 to 6 digits</AppText>
            <PinPad
              disabled={setPin.isPending}
              onSubmit={(pin) => pinFor && setPin.mutate({ member: pinFor, pin })}
            />
            <Button title="Cancel" variant="ghost" onPress={() => setPinFor(null)} />
          </Card>
        </View>
      </Modal>

      <Modal
        visible={removing !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setRemoving(null)}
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
          <Card style={{ gap: spacing.md, maxWidth: 420 }}>
            <AppText variant="h2">{`Remove ${removing?.displayName ?? ""}?`}</AppText>
            <AppText color={colors.textMuted}>
              {`They'll leave the family: their chores that haven't started go to others, and they're signed out of Trevana here. What they've already done stays in your family's history. You can't undo this in the app; to bring them back, ${removing?.role === "PARENT" ? "invite them again" : "add them as a new kid"}.`}
            </AppText>
            <ErrorText message={errorMessage(remove.error)} />
            <Button
              title="Remove"
              variant="danger"
              onPress={() => removing && remove.mutate(removing)}
              loading={remove.isPending}
            />
            <Button title="Cancel" variant="ghost" onPress={() => setRemoving(null)} />
          </Card>
        </View>
      </Modal>

      <Modal
        visible={pairing !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPairing(null)}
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
          <Card style={{ gap: spacing.lg, alignItems: "center", maxWidth: 420 }}>
            <AppText variant="h2">
              {pairing?.kind === "login"
                ? `${pairing.name}'s own login`
                : `Set up ${pairing?.name ?? ""}'s phone`}
            </AppText>
            <AppText color={colors.textMuted} style={{ textAlign: "center" }}>
              {pairing?.kind === "login"
                ? 'On their phone or computer, open Trevana, tap "Got a login code from a parent?", enter this code, and choose an email and password. They keep their history, points, and badges.'
                : 'On their phone, open Trevana Family, tap "Setting up a kid\'s phone?", and enter:'}
            </AppText>
            <AppText
              variant="display"
              style={{ fontFamily: "RobotoMono_500Medium", letterSpacing: 4 }}
              selectable
            >
              {pairing?.code ?? ""}
            </AppText>
            <AppText variant="caption" color={colors.textMuted}>
              {pairing
                ? `Works once, until ${new Date(pairing.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`
                : ""}
            </AppText>
            <Button title="Done" onPress={() => setPairing(null)} />
          </Card>
        </View>
      </Modal>
    </Screen>
  );
}
