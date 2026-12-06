import { useEffect, useMemo, useState } from "react";
import { t } from "ttag";

import {
  fetchPandaChatTestSession,
  useGetPandaChatConfigQuery,
  useUpdatePandaChatConfigMutation,
} from "metabase/api/panda-chat-widget";
import { getErrorMessage } from "metabase/api/utils";
import {
  PANDA_CHAT_CONFIG_CHANGED,
  destroyActivePandaChatWidget,
  testPandaChatConnection,
} from "metabase/common/components/PandaChatWidget/widget-manager";
import { useToast } from "metabase/common/hooks";
import {
  SettingsPageWrapper,
  SettingsSection,
} from "metabase/settings-components";
import {
  Alert,
  Button,
  Group,
  Loader,
  PasswordInput,
  Stack,
  Switch,
  Text,
  TextInput,
} from "metabase/ui";

type FormValues = {
  enabled: boolean;
  baseUrl: string;
  publicKey: string;
  signingSecret: string;
};

export function PandaChatSettingsPage() {
  const { data: config, isLoading } = useGetPandaChatConfigQuery();
  const [updateConfig, updateResult] = useUpdatePandaChatConfigMutation();
  const [sendToast] = useToast();
  const [values, setValues] = useState<FormValues | null>(null);
  const [requiresCspReload, setRequiresCspReload] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    if (config) {
      setValues({
        enabled: config.enabled,
        baseUrl: config.baseUrl,
        publicKey: config.publicKey,
        signingSecret: "",
      });
    }
  }, [config]);

  const isDirty = useMemo(() => {
    if (!config || !values) {
      return false;
    }
    return (
      values.enabled !== config.enabled ||
      values.baseUrl !== config.baseUrl ||
      values.publicKey !== config.publicKey ||
      values.signingSecret.trim() !== ""
    );
  }, [config, values]);

  if (isLoading || !config || !values) {
    return <Loader />;
  }

  const setValue = <Key extends keyof FormValues>(
    key: Key,
    value: FormValues[Key],
  ) => {
    setValues((current) => (current ? { ...current, [key]: value } : current));
  };

  const handleSave = async () => {
    try {
      // This admin document can test a complete configuration before activation.
      const previousComplete =
        config.encryptionAvailable &&
        config.secretConfigured &&
        config.publicKey.trim() !== "";
      const secret = values.signingSecret.trim();
      const saved = await updateConfig({
        enabled: values.enabled,
        baseUrl: values.baseUrl,
        publicKey: values.publicKey,
        ...(secret ? { signingSecret: secret } : {}),
      }).unwrap();
      const nextComplete =
        saved.encryptionAvailable &&
        saved.secretConfigured &&
        saved.publicKey.trim() !== "";
      const cspChanged =
        requiresCspReload ||
        nextComplete !== previousComplete ||
        (nextComplete && saved.baseUrl !== config.baseUrl);

      setValues({
        enabled: saved.enabled,
        baseUrl: saved.baseUrl,
        publicKey: saved.publicKey,
        signingSecret: "",
      });
      setRequiresCspReload(cspChanged);
      sendToast({
        message: t`Panda Chat settings saved`,
        toastColor: "feedback-positive",
      });

      if (cspChanged) {
        destroyActivePandaChatWidget();
      } else {
        window.dispatchEvent(new Event(PANDA_CHAT_CONFIG_CHANGED));
      }
    } catch (error) {
      sendToast({
        message: getErrorMessage(error, t`Could not save Panda Chat settings`),
        toastColor: "feedback-negative",
        icon: "warning",
      });
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    try {
      const session = await fetchPandaChatTestSession();
      await testPandaChatConnection(session);
      sendToast({
        message: t`Panda Chat authenticated successfully`,
        toastColor: "feedback-positive",
      });
    } catch (error) {
      sendToast({
        message: getErrorMessage(error, t`Panda Chat connection failed`),
        toastColor: "feedback-negative",
        icon: "warning",
      });
    } finally {
      setIsTesting(false);
      window.dispatchEvent(new Event(PANDA_CHAT_CONFIG_CHANGED));
    }
  };

  const canTest =
    !isDirty &&
    !requiresCspReload &&
    config.encryptionAvailable &&
    config.secretConfigured &&
    config.publicKey.trim() !== "";

  return (
    <SettingsPageWrapper
      title={t`Panda Chat`}
      description={t`Configure the authenticated chat widget for this Intelligence Hub site.`}
    >
      {!config.encryptionAvailable && (
        <Alert color="error" title={t`Encryption is required`}>
          {t`Set MB_ENCRYPTION_SECRET_KEY before saving a signing secret or enabling Panda Chat.`}
        </Alert>
      )}
      {requiresCspReload && (
        <Alert color="warning" title={t`Reload required`}>
          <Group justify="space-between" align="center">
            <Text>{t`Reload this page to apply the updated browser security policy.`}</Text>
            <Button
              onClick={() => window.location.reload()}
            >{t`Reload`}</Button>
          </Group>
        </Alert>
      )}

      <SettingsSection>
        <Stack gap="lg" maw="40rem">
          <Switch
            label={t`Enabled`}
            description={t`Show Panda Chat to every authenticated user, including admins.`}
            checked={values.enabled}
            disabled={!config.encryptionAvailable && !values.enabled}
            onChange={(event) =>
              setValue("enabled", event.currentTarget.checked)
            }
          />
          <TextInput
            label={t`Service URL`}
            description={t`Only https://chat.salespanda.app is allowed.`}
            value={values.baseUrl}
            onChange={(event) => setValue("baseUrl", event.currentTarget.value)}
          />
          <TextInput
            label={t`Public key`}
            value={values.publicKey}
            onChange={(event) =>
              setValue("publicKey", event.currentTarget.value)
            }
          />
          <PasswordInput
            label={t`Signing secret`}
            description={
              config.secretConfigured
                ? t`A secret is saved. Leave this blank to preserve it, or enter a new secret after rotating it in Panda Chat.`
                : t`Paste the signing secret generated by the Panda Chat console.`
            }
            placeholder={config.secretConfigured ? "********" : undefined}
            value={values.signingSecret}
            disabled={!config.encryptionAvailable}
            onChange={(event) =>
              setValue("signingSecret", event.currentTarget.value)
            }
          />
          <TextInput label={t`Issuer`} value={config.issuer} readOnly />

          <Group>
            <Button
              onClick={handleSave}
              loading={updateResult.isLoading}
              disabled={!isDirty}
            >
              {t`Save changes`}
            </Button>
            <Button
              variant="outline"
              onClick={handleTest}
              loading={isTesting}
              disabled={!canTest}
            >
              {t`Test connection`}
            </Button>
          </Group>
        </Stack>
      </SettingsSection>

      <Alert color="warning" title={t`Shared AI context`}>
        {t`Widget history is isolated per signed-in user, but all users still talk to the same Panda session. Panda may carry conversational context between users.`}
      </Alert>
    </SettingsPageWrapper>
  );
}
