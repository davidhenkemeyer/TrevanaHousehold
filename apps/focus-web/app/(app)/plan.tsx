/**
 * Your plan: what you have now, the three plans (monthly or yearly), and a
 * gift code field. Buying happens on Stripe's own pages: "Choose" opens
 * Stripe Checkout and "Manage billing" its billing portal (card, invoices,
 * cancelling); both come back here with ?checkout=done, and the app asks the
 * API to confirm with Stripe right away. Switching between plans happens
 * here (the API changes the subscription; Stripe charges or credits the
 * difference). The API decides everything; this page only shows it.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FocusPlanDto } from "@trevana/focus-contracts";
import { type BillingInterval, FOCUS_PLAN_TIERS, type FocusPlanTier } from "@trevana/focus-domain";
import {
  AppText,
  BackLink,
  Button,
  Card,
  ChoiceChips,
  ErrorText,
  GradientHeader,
  Screen,
  Section,
  TextField,
  errorMessage,
} from "@trevana/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import {
  money,
  pausedLine,
  planAction,
  planIncludes,
  planSummary,
  tierName,
  yearlySaving,
} from "../../src/features/plan";
import { useApi, useFocusProfile, useRefreshFocus } from "../../src/state/AppProvider";
import { useServerFeatures } from "../../src/state/serverFeatures";
import { colors, spacing } from "../../src/theme";

/** Leaves the app for a Stripe page. */
const goTo = (url: string) => globalThis.location?.assign(url);

export default function PlanScreen() {
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const refreshFocus = useRefreshFocus();
  const profile = useFocusProfile();
  const { focusPayments } = useServerFeatures();
  const { checkout } = useLocalSearchParams<{ checkout?: string }>();
  const [interval, setBilledEvery] = useState<BillingInterval>("year");
  const [confirming, setConfirming] = useState<FocusPlanTier | null>(null);
  const [code, setCode] = useState("");

  const prices = useQuery({
    queryKey: ["planPrices"],
    queryFn: () => api.planPrices(),
    enabled: focusPayments,
  });
  // Every change to the plan updates the profile, goals, and Today (pauses, limits).
  const updated = async (plan?: FocusPlanDto) => {
    if (plan) setConfirming(null);
    await refreshFocus();
    await queryClient.invalidateQueries({ queryKey: ["goals"] });
  };

  // Back from Stripe: confirm now, rather than waiting for its webhook.
  const confirm = useMutation({ mutationFn: () => api.refreshPlan(), onSuccess: updated });
  const confirmed = useRef(false);
  useEffect(() => {
    if (checkout === "done" && !confirmed.current) {
      confirmed.current = true;
      confirm.mutate();
    }
  }, [checkout, confirm]);

  const buy = useMutation({
    mutationFn: (tier: FocusPlanTier) => api.checkout({ tier, interval }),
    onSuccess: ({ url }) => goTo(url),
  });
  const change = useMutation({
    mutationFn: (tier: FocusPlanTier) => api.changePlan({ tier, interval }),
    onSuccess: updated,
  });
  const portal = useMutation({
    mutationFn: () => api.billingPortal(),
    onSuccess: ({ url }) => goTo(url),
  });
  const redeem = useMutation({
    mutationFn: () => api.redeemGift(code),
    onSuccess: async (plan) => {
      setCode("");
      await updated(plan);
    },
  });

  const plan = profile.data?.plan;
  const summary = plan ? planSummary(plan) : null;
  const paused = plan ? pausedLine(plan) : null;
  const back = () => (router.canGoBack() ? router.back() : router.replace("/me"));

  return (
    <Screen
      header={
        <GradientHeader>
          <BackLink onPress={back} />
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            Your plan
          </AppText>
          {summary && <AppText color={colors.onGradient}>{summary.title}</AppText>}
        </GradientHeader>
      }
    >
      <ErrorText message={errorMessage(profile.error ?? confirm.error)} />
      {confirm.isPending && <AppText color={colors.textMuted}>Checking with Stripe…</AppText>}
      {summary?.detail && <AppText>{summary.detail}</AppText>}
      {paused && <AppText color={colors.textMuted}>{paused}</AppText>}

      {plan && focusPayments && (
        <Section title="Plans" hint="Every plan has your coach, the daily email, and streaks.">
          <ChoiceChips
            options={[
              { value: "year", label: "Yearly" },
              { value: "month", label: "Monthly" },
            ]}
            value={interval}
            onChange={(v) => {
              setBilledEvery(v as BillingInterval);
              setConfirming(null);
            }}
          />
          <ErrorText message={errorMessage(prices.error ?? buy.error ?? change.error)} />
          {FOCUS_PLAN_TIERS.map((tier) => {
            const price = prices.data?.prices[tier];
            const amount = price?.[interval];
            const action = planAction(plan, tier, interval);
            const saving =
              interval === "year"
                ? yearlySaving(price?.month?.amount ?? null, price?.year?.amount ?? null)
                : null;
            return (
              <Card key={tier} style={{ gap: spacing.sm }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <AppText variant="h2">{tierName(tier)}</AppText>
                  {amount && (
                    <AppText variant="bodyStrong">
                      {`${money(amount.amount, amount.currency)} ${interval === "year" ? "a year" : "a month"}`}
                    </AppText>
                  )}
                </View>
                <AppText color={colors.textMuted}>{planIncludes(tier)}</AppText>
                {saving && (
                  <AppText variant="caption" color={colors.textMuted}>
                    {saving}
                  </AppText>
                )}
                {action === "current" ? (
                  <AppText variant="caption" color={colors.textMuted}>
                    Your plan
                  </AppText>
                ) : action === "choose" ? (
                  <Button
                    title={`Choose ${tierName(tier)}`}
                    disabled={!amount}
                    loading={buy.isPending && buy.variables === tier}
                    onPress={() => buy.mutate(tier)}
                  />
                ) : confirming === tier ? (
                  <View style={{ gap: spacing.sm }}>
                    <AppText>
                      {`Switch to ${tierName(tier)}, billed ${interval === "year" ? "yearly" : "monthly"}? Stripe charges or credits the difference for the rest of this period now.`}
                    </AppText>
                    <Button
                      title="Switch"
                      loading={change.isPending}
                      onPress={() => change.mutate(tier)}
                    />
                    <Button title="Not now" variant="ghost" onPress={() => setConfirming(null)} />
                  </View>
                ) : (
                  <Button
                    title={`Switch to ${tierName(tier)}`}
                    variant="secondary"
                    disabled={!amount}
                    onPress={() => setConfirming(tier)}
                  />
                )}
              </Card>
            );
          })}
          {plan.paid && (
            <Button
              title="Manage billing"
              variant="secondary"
              loading={portal.isPending}
              onPress={() => portal.mutate()}
            />
          )}
          <ErrorText message={errorMessage(portal.error)} />
          <AppText variant="caption" color={colors.textMuted}>
            Plans renew until you cancel. Cancelling keeps your plan to the end of the period you
            paid for. Payments are handled by Stripe.
          </AppText>
        </Section>
      )}
      {plan && !focusPayments && (
        <AppText color={colors.textMuted}>Plans aren't for sale on this server.</AppText>
      )}

      <Section title="Have a code?">
        <TextField
          label="Gift code"
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          placeholder="XXXX-XXXX-XXXX"
        />
        <ErrorText message={errorMessage(redeem.error)} />
        {redeem.isSuccess && (
          <AppText color={colors.textMuted}>
            {redeem.data.gift
              ? `Done: ${tierName(redeem.data.gift.tier)} until ${new Date(redeem.data.gift.endsAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.`
              : "Done."}
          </AppText>
        )}
        <Button
          title="Use code"
          variant="secondary"
          disabled={!code.trim()}
          loading={redeem.isPending}
          onPress={() => redeem.mutate()}
        />
      </Section>
    </Screen>
  );
}
