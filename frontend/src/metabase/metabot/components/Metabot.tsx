import type { SuggestionModel } from "metabase/rich_text_editing/tiptap/extensions/shared/types";

import type { MetabotAgentId } from "../state";

export interface MetabotChatConfig {
  suggestionModels: SuggestionModel[];
}

export interface MetabotConfig extends MetabotChatConfig {
  agentId: MetabotAgentId;
}

export interface MetabotProps {
  hide?: boolean;
  config?: MetabotConfig;
}

export const MetabotAuthenticated = (_props: MetabotProps) => null;

export const Metabot = (_props: MetabotProps) => null;
