/**
 * Trevana Pro (parents): the family's plan, what Pro adds, and buying it.
 *
 * Buying happens on Stripe's own pages: "Get Pro" opens Stripe Checkout, and
 * "Manage subscription" opens Stripe's billing portal (change plan or card,
 * cancel). Both come back here with ?checkout=done, and the app asks the API
 * to confirm with Stripe, so the plan (and every lock in the app) updates
 * right away instead of waiting for Stripe's webhook. Kids never see this.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { GradientHeader } from "../../src/components/brand";
import { BackLink, Section } from "../../src/components/forms";
import { Screen, errorMessage } from "../../src/components/Screen";
import { AppText, Button, Card, ErrorText, TextField } from "../../src/components/ui";
import {
  basicIncludes,
  proPerks,
  formatPrice,
  planHeadline,
  yearlyLabel,
} from "../../src/features/pro/plan";
import { usePlan } from "../../src/features/pro/ProBadge";
import { useApi, useFamily } from "../../src/state/AppProvider";
import { colors, spacing } from "../../src/theme";

/** Leaves the app for a Stripe page. */
const goTo = (url: string) => globalThis.location?.assign(url);

export default function Pro() {
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { familyId, role } = useFamily();
  const plan = usePlan();
  const { checkout } = useLocalSearchParams<{ checkout?: string }>();
  const isParent = role === "PARENT";

  const prices = useQuery({
    queryKey: ["billingPrices"],
    queryFn: () => api.billingPrices(),
    enabled: isParent,
    staleTime: 60 * 60_000,
  });

  // Back from Stripe: confirm now, then drop ?checkout from the address.
  const confirm = useMutation({
    mutationFn: () => api.refreshBilling(familyId!),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: ["family", familyId] });
      router.replace("/pro");
    },
  });
  const confirmed = useRef(false);
  useEffect(() => {
    if (checkout !== "done" || !familyId || !isParent || confirmed.current) return;
    confirmed.current = true;
    confirm.mutate();
  }, [checkout, familyId, isParent, confirm]);

  const buy = useMutation({
    mutationFn: async (interval: "month" | "year") =>
      goTo((await api.startCheckout(familyId!, interval)).url),
  });
  const manage = useMutation({
    mutationFn: async () => goTo((await api.openBillingPortal(familyId!)).url),
  });

  const [code, setCode] = useState("");
  const redeem = useMutation({
    mutationFn: () => api.redeemGiftCode(familyId!, code),
    onSuccess: async () => {
      setCode("");
      await queryClient.invalidateQueries({ queryKey: ["family", familyId] });
    },
  });

  const subscribed = plan?.reason === "SUBSCRIPTION" && plan.store === "STRIPE";
  const gift = plan?.reason === "SUBSCRIPTION" && plan.store === "PROMOTIONAL";
  const p = prices.data;
  const yearly = p?.yearly;
  const monthly = p?.monthly;
  const busy = buy.isPending || confirm.isPending;

  return (
    <Screen
      header={
        <GradientHeader>
          <BackLink onPress={() => router.back()} />
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            Trevana Pro
          </AppText>
          {plan && <AppText color={colors.onGradient}>{planHeadline(plan, new Date())}</AppText>}
        </GradientHeader>
      }
    >
      {!isParent ? (
        <AppText color={colors.textMuted}>Ask a parent about Trevana Pro.</AppText>
      ) : (
        <>
          <Section title="Pro adds">
            {proPerks(plan).map((perk) => (
              <View key={perk.title} style={{ gap: spacing.xxs }}>
                <AppText variant="bodyStrong">{perk.title}</AppText>
                <AppText color={colors.textMuted}>{perk.detail}</AppText>
              </View>
            ))}
          </Section>

          {confirm.isPending ? (
            <Card style={{ gap: spacing.sm }}>
              <AppText variant="h2">Confirming your subscription…</AppText>
            </Card>
          ) : subscribed ? (
            <Card style={{ gap: spacing.sm }}>
              <AppText variant="h2">You're on Pro. Thank you!</AppText>
              <AppText color={colors.textMuted}>
                One subscription covers the whole family, and any parent can manage it.
              </AppText>
              <Button
                title="Manage subscription"
                variant="secondary"
                onPress={() => manage.mutate()}
                loading={manage.isPending}
              />
            </Card>
          ) : gift ? (
            <Card style={{ gap: spacing.sm }}>
              <AppText variant="h2">Pro is on us</AppText>
              <AppText color={colors.textMuted}>
                Your family has Trevana Pro as a gift. Enjoy!
              </AppText>
            </Card>
          ) : p && !p.available ? (
            <Card style={{ gap: spacing.sm }}>
              <AppText color={colors.textMuted}>
                Purchases aren't set up on this server yet.
              </AppText>
            </Card>
          ) : (
            <Card style={{ gap: spacing.md }}>
              <AppText variant="h2">
                {plan?.reason === "TRIAL" ? "Keep Pro after your trial" : "Get Pro"}
              </AppText>
              <ErrorText message={errorMessage(prices.error)} />
              {yearly && (
                <Button
                  title={yearlyLabel(
                    formatPrice(yearly.amount, yearly.currency),
                    formatPrice(Math.round(yearly.amount / 12), yearly.currency),
                  )}
                  onPress={() => buy.mutate("year")}
                  disabled={busy}
                  loading={buy.isPending && buy.variables === "year"}
                />
              )}
              {monthly && (
                <Button
                  title={`${formatPrice(monthly.amount, monthly.currency)} a month`}
                  variant="secondary"
                  onPress={() => buy.mutate("month")}
                  disabled={busy}
                  loading={buy.isPending && buy.variables === "month"}
                />
              )}
              <AppText variant="caption" color={colors.textMuted}>
                Secure checkout by Stripe. One subscription covers the whole family. Cancel any
                time; if Pro ends, nothing is deleted and everyone keeps what they've earned.
              </AppText>
            </Card>
          )}
          <ErrorText message={errorMessage(buy.error ?? manage.error ?? confirm.error)} />

          {!subscribed && (
            <Card style={{ gap: spacing.md }}>
              <AppText variant="h2">Have a code?</AppText>
              {redeem.isSuccess && plan?.endsAt ? (
                <AppText variant="bodyStrong" color={colors.primary}>
                  {`Thanks! Your family has Pro until ${new Date(plan.endsAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}.`}
                </AppText>
              ) : (
                <>
                  <TextField
                    label="Gift code"
                    value={code}
                    onChangeText={(v) => setCode(v.toUpperCase())}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    placeholder="ABCD-2345-EFGH"
                    onSubmitEditing={() => redeem.mutate()}
                  />
                  <ErrorText message={errorMessage(redeem.error)} />
                  <Button
                    title="Redeem"
                    variant="secondary"
                    onPress={() => redeem.mutate()}
                    loading={redeem.isPending}
                    disabled={code.replace(/[^A-Za-z0-9]/g, "").length !== 12}
                  />
                </>
              )}
            </Card>
          )}

          <Section title="Basic, free forever">
            {basicIncludes(plan).map((line) => (
              <AppText key={line} color={colors.textMuted}>
                {`• ${line}`}
              </AppText>
            ))}
          </Section>
        </>
      )}
    </Screen>
  );
}
