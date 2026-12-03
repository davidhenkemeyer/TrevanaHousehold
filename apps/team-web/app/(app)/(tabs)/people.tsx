/**
 * People: everyone in the workspace with their role and weekly capacity,
 * invitations (admins), and teams (managers). The API decides who can do
 * what; this screen only offers what the caller's role allows.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { WorkspaceMember } from "@trevana/team-contracts";
import type { WorkspaceRole } from "@trevana/team-domain";
import {
  WORKSPACE_ROLE_LABELS,
  canAdminister,
  canManage,
  formatMinutes,
} from "@trevana/team-domain";
import {
  AppText,
  Avatar,
  Button,
  Card,
  ChoiceChips,
  ErrorText,
  GradientHeader,
  Screen,
  Section,
  SelectChip,
  Sheet,
  TextField,
  errorMessage,
} from "@trevana/ui";
import { useState } from "react";
import { View } from "react-native";
import { useApi, useRefreshWorkspace, useWorkspace } from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";

const ROLE_OPTIONS = (["MEMBER", "MANAGER", "ADMIN"] as const).map((value) => ({
  value,
  label: WORKSPACE_ROLE_LABELS[value],
}));

export default function People() {
  const api = useApi();
  const queryClient = useQueryClient();
  const refresh = useRefreshWorkspace();
  const { workspaceId, detail, role } = useWorkspace();
  const isAdmin = role !== undefined && canAdminister(role);
  const isManager = role !== undefined && canManage(role);
  const members = detail.data?.members ?? [];
  const teams = detail.data?.teams ?? [];

  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>("MEMBER");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const invites = useQuery({
    queryKey: ["invites", workspaceId],
    queryFn: () => api.invites(workspaceId!),
    enabled: workspaceId !== undefined && isAdmin,
  });
  const invite = useMutation({
    mutationFn: () => api.invite(workspaceId!, { email: email.trim(), role: inviteRole }),
    onSuccess: (result) => {
      setEmail("");
      setShareUrl(result.emailed ? null : result.url);
      void queryClient.invalidateQueries({ queryKey: ["invites"] });
    },
  });
  const revoke = useMutation({
    mutationFn: (inviteId: string) => api.revokeInvite(workspaceId!, inviteId),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["invites"] }),
  });

  const [editing, setEditing] = useState<WorkspaceMember | null>(null);
  const [newTeam, setNewTeam] = useState("");
  const createTeam = useMutation({
    mutationFn: () => api.createTeam(workspaceId!, { name: newTeam.trim() }),
    onSuccess: () => {
      setNewTeam("");
      void refresh();
    },
  });
  const toggleTeamMember = useMutation({
    mutationFn: (input: { teamId: string; memberIds: string[] }) =>
      api.updateTeam(workspaceId!, input.teamId, { memberIds: input.memberIds }),
    onSuccess: () => void refresh(),
  });

  return (
    <Screen
      header={
        <GradientHeader>
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            People
          </AppText>
          <AppText color={colors.onGradient}>
            {`${members.length} ${members.length === 1 ? "person" : "people"} · ${teams.length} ${teams.length === 1 ? "team" : "teams"}`}
          </AppText>
        </GradientHeader>
      }
    >
      <Section title="Everyone">
        {members.map((m) => (
          <Card key={m.id} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
            <Avatar name={m.displayName} color={m.avatarColor} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="bodyStrong">{m.displayName}</AppText>
              <AppText variant="caption" color={colors.textMuted}>
                {`${WORKSPACE_ROLE_LABELS[m.role]} · ${formatMinutes(m.weeklyCapacityMinutes)} a week${m.email ? ` · ${m.email}` : ""}`}
              </AppText>
            </View>
            {isManager && <Button title="Edit" variant="ghost" onPress={() => setEditing(m)} />}
          </Card>
        ))}
      </Section>

      {isAdmin && (
        <Section title="Invite someone" hint="They get an email with a link to join.">
          <Card style={{ gap: spacing.md }}>
            <TextField
              label="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              inputMode="email"
            />
            <ChoiceChips options={ROLE_OPTIONS} value={inviteRole} onChange={setInviteRole} />
            <ErrorText message={errorMessage(invite.error)} />
            {shareUrl && (
              <AppText selectable color={colors.textMuted}>
                {`The email couldn't be sent. Share this link instead: ${shareUrl}`}
              </AppText>
            )}
            <Button
              title="Send invitation"
              onPress={() => invite.mutate()}
              loading={invite.isPending}
              disabled={!email.includes("@")}
            />
          </Card>
          {(invites.data?.invites ?? []).map((i) => (
            <Card
              key={i.id}
              style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}
            >
              <View style={{ flex: 1 }}>
                <AppText>{i.email}</AppText>
                <AppText variant="caption" color={colors.textMuted}>
                  {`Invited as ${WORKSPACE_ROLE_LABELS[i.role]} · waiting`}
                </AppText>
              </View>
              <Button title="Cancel" variant="ghost" onPress={() => revoke.mutate(i.id)} />
            </Card>
          ))}
        </Section>
      )}

      <Section title="Teams" hint="Tap a name to add or remove them from a team.">
        {teams.map((team) => (
          <Card key={team.id} style={{ gap: spacing.sm }}>
            <AppText variant="bodyStrong">{team.name}</AppText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
              {members.map((m) => {
                const inTeam = team.memberIds.includes(m.id);
                return (
                  <SelectChip
                    key={m.id}
                    label={m.displayName}
                    selected={inTeam}
                    onPress={() =>
                      isManager &&
                      toggleTeamMember.mutate({
                        teamId: team.id,
                        memberIds: inTeam
                          ? team.memberIds.filter((id) => id !== m.id)
                          : [...team.memberIds, m.id],
                      })
                    }
                  />
                );
              })}
            </View>
          </Card>
        ))}
        <ErrorText message={errorMessage(toggleTeamMember.error ?? createTeam.error)} />
        {isManager && (
          <Card style={{ gap: spacing.md }}>
            <TextField
              label="New team"
              value={newTeam}
              onChangeText={setNewTeam}
              placeholder="Front desk"
            />
            <Button
              title="Add team"
              variant="secondary"
              onPress={() => createTeam.mutate()}
              loading={createTeam.isPending}
              disabled={newTeam.trim() === ""}
            />
          </Card>
        )}
      </Section>

      {editing && workspaceId && (
        <EditMember
          member={editing}
          workspaceId={workspaceId}
          canChangeRole={isAdmin}
          onClose={() => setEditing(null)}
        />
      )}
    </Screen>
  );
}

function EditMember({
  member,
  workspaceId,
  canChangeRole,
  onClose,
}: {
  member: WorkspaceMember;
  workspaceId: string;
  canChangeRole: boolean;
  onClose: () => void;
}) {
  const api = useApi();
  const refresh = useRefreshWorkspace();
  const [role, setRole] = useState<WorkspaceRole>(member.role);
  const [hours, setHours] = useState(String(member.weeklyCapacityMinutes / 60));
  const minutes = Math.round(Number(hours) * 60);
  const valid = Number.isFinite(minutes) && minutes >= 0 && minutes <= 80 * 60;
  const save = useMutation({
    mutationFn: () =>
      api.updateMember(workspaceId, member.id, {
        weeklyCapacityMinutes: minutes,
        ...(canChangeRole && role !== member.role && { role }),
      }),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.removeMember(workspaceId, member.id),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  return (
    <Sheet visible onClose={onClose}>
      <View style={{ gap: spacing.lg }}>
        <AppText variant="h2">{member.displayName}</AppText>
        {canChangeRole && <ChoiceChips options={ROLE_OPTIONS} value={role} onChange={setRole} />}
        <TextField
          label="Hours a week (for planning recurring work)"
          value={hours}
          onChangeText={setHours}
          inputMode="decimal"
          keyboardType="decimal-pad"
        />
        <ErrorText message={errorMessage(save.error ?? remove.error)} />
        <Button
          title="Save"
          onPress={() => save.mutate()}
          loading={save.isPending}
          disabled={!valid}
        />
        {canChangeRole && (
          <Button
            title="Remove from workspace"
            variant="danger"
            onPress={() => remove.mutate()}
            loading={remove.isPending}
          />
        )}
      </View>
    </Sheet>
  );
}
