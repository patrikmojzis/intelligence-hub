import { api } from "metabase/api/client";

import { Api } from "./api";

export type PandaChatSession = {
  enabled: true;
  baseUrl: string;
  publicKey: string;
  issuer: string;
  identityToken: string;
  expiresAt: number;
};

export type PandaChatConfig = {
  enabled: boolean;
  baseUrl: string;
  publicKey: string;
  issuer: string;
  signingSecret: string | null;
  secretConfigured: boolean;
  encryptionAvailable: boolean;
};

export type UpdatePandaChatConfig = {
  enabled: boolean;
  baseUrl: string;
  publicKey: string;
  signingSecret?: string;
};

export async function fetchPandaChatSession(
  signal?: AbortSignal,
): Promise<PandaChatSession | null> {
  const response = await api.fetch({
    method: "POST",
    url: "/api/panda-chat-widget/session",
    signal,
  });

  if (response.status === 204) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Panda Chat session failed with status ${response.status}`);
  }

  return (await response.json()) as PandaChatSession;
}

export async function fetchPandaChatTestSession(): Promise<PandaChatSession> {
  return (await api.request({
    method: "POST",
    url: "/api/panda-chat-widget/test-session",
  })) as PandaChatSession;
}

export const pandaChatWidgetApi = Api.injectEndpoints({
  endpoints: (builder) => ({
    getPandaChatConfig: builder.query<PandaChatConfig, void>({
      query: () => ({
        method: "GET",
        url: "/api/panda-chat-widget/config",
      }),
      providesTags: ["session-properties"],
    }),
    updatePandaChatConfig: builder.mutation<
      PandaChatConfig,
      UpdatePandaChatConfig
    >({
      query: (body) => ({
        method: "PUT",
        url: "/api/panda-chat-widget/config",
        body,
      }),
      invalidatesTags: ["session-properties"],
    }),
  }),
});

export const { useGetPandaChatConfigQuery, useUpdatePandaChatConfigMutation } =
  pandaChatWidgetApi;
