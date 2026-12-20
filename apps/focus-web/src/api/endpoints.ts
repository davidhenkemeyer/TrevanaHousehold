/**
 * One typed function per API endpoint Trevana Focus uses: the shared account
 * routes (/v1/auth, /v1/me) and Focus's own (/v1/focus). Types come from the
 * contracts packages, so an API change shows up here as a type error.
 */
import type {
  AuthResponse,
  ChangePasswordBody,
  ConnectionList,
  ConsentBody,
  ConsentInfo,
  ConsentRequest,
  ConsentResponse,
  LoginBody,
  MeResponse,
  PasswordStatus,
  RedeemLinkResponse,
  ServerFeatures,
  SignupBody,
  Tokens,
} from "@trevana/contracts";
import type {
  CheckInBody,
  CoachThread,
  ProfileFacts,
  StartCoachThreadBody,
  StartProposedGoalBody,
  CreateEntryBody,
  CreateGoalBody,
  CreatePlanItemBody,
  FocusChoosePlanBody,
  FocusPlanDto,
  FocusPrices,
  FocusProfileResponse,
  FocusToday,
  GoalActionBody,
  GoalDetail,
  GoalDto,
  GoalEntryDto,
  GoalList,
  GoalTemplates,
  PlanItemDto,
  UpdateFocusProfileBody,
  UpdateGoalBody,
  UpdatePlanItemBody,
} from "@trevana/focus-contracts";
import type { HttpClient } from "@trevana/ui/client";

export function createApi(http: HttpClient) {
  const f = (path: string) => `/v1/focus${path}`;
  return {
    // The account (shared with Trevana Family)
    signup: (body: SignupBody) =>
      // The welcome email names Focus and links back here.
      http.request<AuthResponse>(
        "POST",
        "/v1/auth/signup",
        { ...body, app: "focus" },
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
    // What this server can do (the coach needs an AI key).
    serverFeatures: () =>
      http.request<ServerFeatures>("GET", "/v1/features", undefined, { auth: false }),
    // "Forgot your password?": the email names Trevana Focus and its link opens this app.
    requestPasswordReset: (email: string) =>
      http.request<void>(
        "POST",
        "/v1/auth/password-reset",
        { email, app: "focus" },
        { auth: false },
      ),
    passwordStatus: () => http.request<PasswordStatus>("GET", "/v1/auth/password"),
    changePassword: (body: Omit<ChangePasswordBody, "app">) =>
      http.request<{ emailed: boolean }>("POST", "/v1/auth/password", { ...body, app: "focus" }),
    // One-tap links (/go/<token>). Sends the access token when there is one,
    // so a used link opened by the same person still opens its page.
    redeemLink: (token: string) =>
      http.request<RedeemLinkResponse>("POST", "/v1/auth/link", { token }),

    // Profile (created on first use, with the 18+ confirmation)
    profile: () => http.request<FocusProfileResponse>("GET", f("/profile")),
    updateProfile: (body: UpdateFocusProfileBody) =>
      http.request<FocusProfileResponse>("PATCH", f("/profile"), body),
    // Unsubscribing from the daily email, from its link (no sign-in needed).
    unsubscribe: (token: string) =>
      http.request<{ status: "unsubscribed" }>(
        "POST",
        f(`/unsubscribe?token=${encodeURIComponent(token)}`),
        {},
        { auth: false },
      ),

    // Goals
    templates: () => http.request<GoalTemplates>("GET", f("/templates")),
    goals: () => http.request<GoalList>("GET", f("/goals")),
    goal: (id: string) => http.request<GoalDetail>("GET", f(`/goals/${id}`)),
    createGoal: (body: CreateGoalBody) => http.request<GoalDto>("POST", f("/goals"), body),
    updateGoal: (id: string, body: UpdateGoalBody) =>
      http.request<GoalDto>("PATCH", f(`/goals/${id}`), body),
    actOnGoal: (id: string, body: GoalActionBody) =>
      http.request<GoalDto>("POST", f(`/goals/${id}/actions`), body),

    // Plan steps
    addStep: (goalId: string, body: CreatePlanItemBody) =>
      http.request<PlanItemDto>("POST", f(`/goals/${goalId}/plan-items`), body),
    updateStep: (id: string, body: UpdatePlanItemBody) =>
      http.request<PlanItemDto>("PATCH", f(`/plan-items/${id}`), body),
    removeStep: (id: string) => http.request<void>("DELETE", f(`/plan-items/${id}`)),

    // The log
    log: (goalId: string, body: CreateEntryBody) =>
      http.request<GoalEntryDto>("POST", f(`/goals/${goalId}/entries`), body),
    deleteEntry: (id: string) => http.request<void>("DELETE", f(`/entries/${id}`)),

    // Today
    today: (date?: string) =>
      http.request<FocusToday>("GET", f(date ? `/today?date=${date}` : "/today")),
    checkIn: (body: CheckInBody) => http.request<{ done: boolean }>("POST", f("/check-ins"), body),
    uncheck: (body: CheckInBody) =>
      http.request<{ done: boolean }>("DELETE", f("/check-ins"), body),

    // The coach
    startCoachChat: (body: StartCoachThreadBody) =>
      http.request<CoachThread>("POST", f("/coach/threads"), body),
    coachChat: (id: string) => http.request<CoachThread>("GET", f(`/coach/threads/${id}`)),
    sendToCoach: (id: string, message: string) =>
      http.request<CoachThread>("POST", f(`/coach/threads/${id}/messages`), { message }),
    retryCoach: (id: string) =>
      http.request<CoachThread>("POST", f(`/coach/threads/${id}/retry`), {}),
    startProposedGoal: (id: string, body: StartProposedGoalBody) =>
      http.request<GoalDto>("POST", f(`/coach/threads/${id}/start`), body),
    coachFacts: () => http.request<ProfileFacts>("GET", f("/coach/facts")),
    deleteCoachFact: (id: string) => http.request<void>("DELETE", f(`/coach/facts/${id}`)),

    // Plans and billing (Checkout and the portal are Stripe's own pages)
    planPrices: () => http.request<FocusPrices>("GET", f("/billing/prices")),
    checkout: (body: FocusChoosePlanBody) =>
      http.request<{ url: string }>("POST", f("/billing/checkout"), body),
    changePlan: (body: FocusChoosePlanBody) =>
      http.request<FocusPlanDto>("POST", f("/billing/change"), body),
    billingPortal: () => http.request<{ url: string }>("POST", f("/billing/portal"), {}),
    refreshPlan: () => http.request<FocusPlanDto>("POST", f("/billing/refresh"), {}),
    redeemGift: (code: string) =>
      http.request<FocusPlanDto>("POST", f("/billing/redeem"), { code }),

    // Connecting Claude (the consent screen and Me > Connected apps)
    consentInfo: (request: ConsentRequest) =>
      http.request<ConsentInfo>(
        "GET",
        `/v1/oauth/consent?${new URLSearchParams(request as Record<string, string>)}`,
      ),
    decideConsent: (body: ConsentBody) =>
      http.request<ConsentResponse>("POST", "/v1/oauth/consent", body),
    connections: () => http.request<ConnectionList>("GET", "/v1/oauth/connections?app=focus"),
    disconnect: (id: string) => http.request<void>("DELETE", `/v1/oauth/connections/${id}`),
  };
}

export type Api = ReturnType<typeof createApi>;
