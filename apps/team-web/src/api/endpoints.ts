/**
 * One typed function per API endpoint Trevana Team uses: the shared account
 * routes (/v1/auth, /v1/me) and Team's own (/v1/team). Types come from the
 * contracts packages, so an API change shows up here as a type error.
 */
import type {
  AuthResponse,
  ChangePasswordBody,
  LoginBody,
  MeResponse,
  PasswordStatus,
  RedeemLinkResponse,
  SignupBody,
  Tokens,
} from "@trevana/contracts";
import type {
  AcceptWorkspaceInviteResponse,
  Backlog,
  CreateSprintBody,
  CreateTimeOffBody,
  MoveInBacklogBody,
  Sprint,
  SprintDetail,
  SprintList,
  SprintTasksBody,
  TimeOff,
  TimeOffList,
  UpdateSprintBody,
  Workload,
  WorkloadQuery,
  CreateCommentBody,
  CreateTaskBody,
  CreateTeamBody,
  CreateTimeEntryBody,
  CreateWorkspaceBody,
  CreateWorkspaceInviteBody,
  CreateWorkspaceInviteResponse,
  InvitePreview,
  ListTasksQuery,
  MyWorkspaces,
  Task,
  TaskActionBody,
  TaskComment,
  TaskDetail,
  TaskList,
  Team,
  TimeEntry,
  Today,
  UpdateMemberBody,
  UpdateTaskBody,
  UpdateTeamBody,
  UpdateWorkspaceBody,
  WorkspaceDetail,
  WorkspaceInviteList,
  WorkspaceMember,
} from "@trevana/team-contracts";
import type { HttpClient } from "@trevana/ui/client";

export function createApi(http: HttpClient) {
  const ws = (id: string, path = "") => `/v1/team/workspaces/${id}${path}`;
  const query = (q: Record<string, string | undefined>) => {
    const parts = Object.entries(q).filter((e): e is [string, string] => e[1] !== undefined);
    return parts.length === 0 ? "" : `?${new URLSearchParams(parts).toString()}`;
  };
  return {
    // The account (shared with Trevana Family)
    signup: (body: SignupBody) =>
      // The welcome email names Team and links back here.
      http.request<AuthResponse>(
        "POST",
        "/v1/auth/signup",
        { ...body, app: "team" },
        { auth: false },
      ),
    login: (body: LoginBody) =>
      http.request<AuthResponse>("POST", "/v1/auth/login", body, { auth: false }),
    // The web app has no refresh token of its own: the browser sends the
    // shared sign-in cookie, so a session from Trevana Family works here too.
    refresh: (refreshToken?: string) =>
      http.request<Tokens>("POST", "/v1/auth/refresh", refreshToken ? { refreshToken } : {}, {
        auth: false,
      }),
    logout: (refreshToken?: string) =>
      http.request<void>("POST", "/v1/auth/logout", refreshToken ? { refreshToken } : {}, {
        auth: false,
      }),
    me: () => http.request<MeResponse>("GET", "/v1/me"),
    // "Forgot your password?": the email names Trevana Team and its link opens this app.
    requestPasswordReset: (email: string) =>
      http.request<void>(
        "POST",
        "/v1/auth/password-reset",
        { email, app: "team" },
        { auth: false },
      ),
    passwordStatus: () => http.request<PasswordStatus>("GET", "/v1/auth/password"),
    changePassword: (body: Omit<ChangePasswordBody, "app">) =>
      http.request<{ emailed: boolean }>("POST", "/v1/auth/password", { ...body, app: "team" }),
    // One-tap links (/go/<token>). Sends the access token when there is one,
    // so a used link opened by the same person still opens its page.
    redeemLink: (token: string) =>
      http.request<RedeemLinkResponse>("POST", "/v1/auth/link", { token }),

    // Workspaces
    myWorkspaces: () => http.request<MyWorkspaces>("GET", "/v1/team/workspaces"),
    createWorkspace: (body: CreateWorkspaceBody) =>
      http.request<WorkspaceDetail>("POST", "/v1/team/workspaces", body),
    workspace: (id: string) => http.request<WorkspaceDetail>("GET", ws(id)),
    updateWorkspace: (id: string, body: UpdateWorkspaceBody) =>
      http.request<WorkspaceDetail>("PATCH", ws(id), body),
    updateMember: (id: string, memberId: string, body: UpdateMemberBody) =>
      http.request<WorkspaceMember>("PATCH", ws(id, `/members/${memberId}`), body),
    removeMember: (id: string, memberId: string) =>
      http.request<void>("DELETE", ws(id, `/members/${memberId}`)),
    createTeam: (id: string, body: CreateTeamBody) =>
      http.request<Team>("POST", ws(id, "/teams"), body),
    updateTeam: (id: string, teamId: string, body: UpdateTeamBody) =>
      http.request<Team>("PATCH", ws(id, `/teams/${teamId}`), body),

    // Invites
    invite: (id: string, body: CreateWorkspaceInviteBody) =>
      http.request<CreateWorkspaceInviteResponse>("POST", ws(id, "/invites"), body),
    invites: (id: string) => http.request<WorkspaceInviteList>("GET", ws(id, "/invites")),
    revokeInvite: (id: string, inviteId: string) =>
      http.request<void>("DELETE", ws(id, `/invites/${inviteId}`)),
    previewInvite: (token: string) =>
      http.request<InvitePreview>("POST", "/v1/team/invites/preview", { token }, { auth: false }),
    acceptInvite: (token: string) =>
      http.request<AcceptWorkspaceInviteResponse>("POST", "/v1/team/invites/accept", { token }),

    // Tasks
    today: (id: string) => http.request<Today>("GET", ws(id, "/today")),
    tasks: (id: string, q: ListTasksQuery = {}) =>
      http.request<TaskList>("GET", ws(id, `/tasks${query({ ...q })}`)),
    createTask: (id: string, body: CreateTaskBody) =>
      http.request<Task>("POST", ws(id, "/tasks"), body),
    task: (id: string, taskId: string) =>
      http.request<TaskDetail>("GET", ws(id, `/tasks/${taskId}`)),
    updateTask: (id: string, taskId: string, body: UpdateTaskBody) =>
      http.request<TaskDetail>("PATCH", ws(id, `/tasks/${taskId}`), body),
    actOnTask: (id: string, taskId: string, body: TaskActionBody) =>
      http.request<TaskDetail>("POST", ws(id, `/tasks/${taskId}/actions`), body),
    comment: (id: string, taskId: string, body: CreateCommentBody) =>
      http.request<TaskComment>("POST", ws(id, `/tasks/${taskId}/comments`), body),
    logTime: (id: string, taskId: string, body: CreateTimeEntryBody) =>
      http.request<TimeEntry>("POST", ws(id, `/tasks/${taskId}/time`), body),
    deleteTime: (id: string, taskId: string, entryId: string) =>
      http.request<void>("DELETE", ws(id, `/tasks/${taskId}/time/${entryId}`)),

    // Sprints (a team's Sprints layer)
    sprints: (id: string, teamId: string) =>
      http.request<SprintList>("GET", ws(id, `/teams/${teamId}/sprints`)),
    createSprint: (id: string, teamId: string, body: CreateSprintBody) =>
      http.request<Sprint>("POST", ws(id, `/teams/${teamId}/sprints`), body),
    updateSprint: (id: string, teamId: string, sprintId: string, body: UpdateSprintBody) =>
      http.request<Sprint>("PATCH", ws(id, `/teams/${teamId}/sprints/${sprintId}`), body),
    sprint: (id: string, teamId: string, sprintId: string) =>
      http.request<SprintDetail>("GET", ws(id, `/teams/${teamId}/sprints/${sprintId}`)),
    sprintTasks: (id: string, teamId: string, sprintId: string, body: SprintTasksBody) =>
      http.request<SprintDetail>(
        "POST",
        ws(id, `/teams/${teamId}/sprints/${sprintId}/tasks`),
        body,
      ),
    startSprint: (id: string, teamId: string, sprintId: string) =>
      http.request<SprintDetail>("POST", ws(id, `/teams/${teamId}/sprints/${sprintId}/start`)),
    finishSprint: (id: string, teamId: string, sprintId: string) =>
      http.request<SprintDetail>("POST", ws(id, `/teams/${teamId}/sprints/${sprintId}/finish`)),
    backlog: (id: string, teamId: string) =>
      http.request<Backlog>("GET", ws(id, `/teams/${teamId}/backlog`)),
    moveInBacklog: (id: string, teamId: string, body: MoveInBacklogBody) =>
      http.request<Backlog>("POST", ws(id, `/teams/${teamId}/backlog/move`), body),

    // Workload and time off
    workload: (id: string, q: WorkloadQuery = {}) =>
      http.request<Workload>(
        "GET",
        ws(
          id,
          `/workload${query({ teamId: q.teamId, weeks: q.weeks === undefined ? undefined : String(q.weeks) })}`,
        ),
      ),
    timeOff: (id: string) => http.request<TimeOffList>("GET", ws(id, "/time-off")),
    addTimeOff: (id: string, body: CreateTimeOffBody) =>
      http.request<TimeOff>("POST", ws(id, "/time-off"), body),
    removeTimeOff: (id: string, timeOffId: string) =>
      http.request<void>("DELETE", ws(id, `/time-off/${timeOffId}`)),
  };
}

export type Api = ReturnType<typeof createApi>;
