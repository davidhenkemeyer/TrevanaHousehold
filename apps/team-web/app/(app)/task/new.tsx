/** A new task (from Today or a team's board). */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AppText,
  BackLink,
  Button,
  Card,
  ErrorText,
  GradientHeader,
  Screen,
  errorMessage,
} from "@trevana/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { TaskForm, initialValues, toBody } from "../../../src/features/TaskForm";
import { useApi, useWorkspace } from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";

export default function NewTask() {
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ teamId?: string }>();
  const { workspaceId, detail } = useWorkspace();
  const [values, setValues] = useState(() =>
    initialValues(detail.data, params.teamId ? { teamId: params.teamId } : undefined),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const create = useMutation({
    mutationFn: (body: Parameters<typeof api.createTask>[1]) => api.createTask(workspaceId!, body),
    onSuccess: async (task) => {
      await queryClient.invalidateQueries({ queryKey: ["today"] });
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      router.replace(`/task/${task.id}`);
    },
  });
  const submit = () => {
    const result = toBody({ ...values, teamId: values.teamId || detail.data?.teams[0]?.id || "" });
    if ("error" in result) return setFormError(result.error);
    setFormError(null);
    create.mutate(result.body);
  };

  return (
    <Screen
      header={
        <GradientHeader>
          <BackLink onPress={back} />
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            New task
          </AppText>
        </GradientHeader>
      }
    >
      <Card style={{ gap: spacing.lg }}>
        <TaskForm values={values} onChange={setValues} detail={detail.data} />
        <ErrorText message={formError ?? errorMessage(create.error)} />
        <Button title="Create task" onPress={submit} loading={create.isPending} />
      </Card>
    </Screen>
  );
}
