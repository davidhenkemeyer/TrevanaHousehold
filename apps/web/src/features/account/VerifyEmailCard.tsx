/**
 * "Confirm your email": shown while the signed-in person has an email address
 * that isn't confirmed yet. Daily emails only go to confirmed addresses, so
 * this is what turns the daily summary on. Kid profiles have no email and
 * never see it.
 */
import { useMutation } from "@tanstack/react-query";
import { AppText, Button, Card, ErrorText } from "../../components/ui";
import { errorMessage } from "../../components/Screen";
import { useApi, useMe } from "../../state/AppProvider";
import { useServerFeatures } from "../../state/serverFeatures";
import { colors, spacing } from "../../theme";

export function VerifyEmailCard() {
  const api = useApi();
  const me = useMe();
  const resend = useMutation({ mutationFn: () => api.resendVerification() });
  const { email: emailAvailable } = useServerFeatures();
  const user = me.data?.user;
  if (!emailAvailable || !user?.email || user.emailVerified || user.isDemo) return null;

  return (
    <Card style={{ gap: spacing.md }}>
      <AppText variant="h2" accessibilityRole="header">
        Confirm your email
      </AppText>
      <AppText color={colors.textMuted}>
        {`We sent a link to ${user.email}. Tap it to confirm your address, so Trevana can send you a short daily summary.`}
      </AppText>
      <ErrorText message={errorMessage(resend.error)} />
      {resend.isSuccess ? (
        <AppText variant="bodyStrong" color={colors.primary}>
          Sent! Check your inbox (and your spam folder).
        </AppText>
      ) : (
        <Button
          title="Send it again"
          variant="secondary"
          onPress={() => resend.mutate()}
          loading={resend.isPending}
        />
      )}
    </Card>
  );
}
