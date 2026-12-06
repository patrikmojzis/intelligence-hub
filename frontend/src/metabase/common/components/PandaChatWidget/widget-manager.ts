import type { PandaChatSession } from "metabase/api/panda-chat-widget";
import { getCspNonce } from "metabase/utils/csp";

type AuthState =
  | "anonymous"
  | "signing-in"
  | "authenticated"
  | "expired"
  | "error";

type WidgetState = {
  lifecycle: "idle" | "initializing" | "ready" | "error" | "destroyed";
  auth: AuthState;
};

export type PandaChatWidget = {
  init(options: {
    publicKey: string;
    baseUrl: string;
    launcher: boolean;
    styleNonce?: string;
  }): Promise<WidgetState>;
  signIn(options: { token: string }): Promise<WidgetState>;
  destroy(): void;
};

type PandaChatWidgetFactory = PandaChatWidget & {
  create(): PandaChatWidget;
};

declare global {
  interface Window {
    PandaChatWidget?: PandaChatWidgetFactory;
  }
}

const LOADER_ID = "intelligence-hub-panda-chat-loader";
const LOADER_PATH = "/vendor/panda-chat-widget-loader.js";
const AUTHENTICATION_TIMEOUT_MS = 10_000;

let loaderPromise: Promise<PandaChatWidgetFactory> | null = null;
let activeWidget: PandaChatWidget | null = null;
let activeConfig: Pick<
  PandaChatSession,
  "baseUrl" | "publicKey" | "issuer"
> | null = null;
let pendingWidget: PandaChatWidget | null = null;
let activeGeneration = 0;

function loaderUrl(baseUrl: string) {
  return new URL(LOADER_PATH, `${baseUrl}/`).toString();
}

function ensureLoader(session: PandaChatSession) {
  // The page CSP and the widget loader must both trust this exact origin.
  if (session.baseUrl !== "https://chat.salespanda.app") {
    throw new Error("Untrusted Panda Chat origin");
  }
  if (window.PandaChatWidget?.create) {
    return Promise.resolve(window.PandaChatWidget);
  }
  if (loaderPromise) {
    return loaderPromise;
  }

  loaderPromise = new Promise<PandaChatWidgetFactory>((resolve, reject) => {
    const script = document.createElement("script");
    script.id = LOADER_ID;
    script.src = loaderUrl(session.baseUrl);
    script.async = true;
    script.dataset.publicKey = session.publicKey;
    script.dataset.baseUrl = session.baseUrl;
    script.dataset.launcher = "false";
    script.addEventListener("load", () => {
      const factory = window.PandaChatWidget;
      if (!factory?.create) {
        loaderPromise = null;
        reject(new Error("Panda Chat loader did not expose its controller"));
        return;
      }

      // Classic loading auto-mounts one instance. It is deliberately hidden and
      // immediately released; the Hub owns explicit instances from here on.
      factory.destroy();
      resolve(factory);
    });
    script.addEventListener("error", () => {
      loaderPromise = null;
      script.remove();
      reject(new Error("Panda Chat loader failed to load"));
    });
    document.head.appendChild(script);
  });

  return loaderPromise;
}

function destroy(widget: PandaChatWidget | null) {
  widget?.destroy();
}

async function authenticateWidget(
  widget: PandaChatWidget,
  identityToken: string,
) {
  let timeoutId: number | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timeoutId = window.setTimeout(() => {
      reject(new Error("Panda Chat authentication timed out"));
    }, AUTHENTICATION_TIMEOUT_MS);
  });

  try {
    return await Promise.race([
      widget.signIn({ token: identityToken }),
      timeout,
    ]);
  } finally {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  }
}

function ownsPendingWidget(widget: PandaChatWidget, generation: number) {
  return generation === activeGeneration && pendingWidget === widget;
}

export function destroyActivePandaChatWidget(widget?: PandaChatWidget) {
  if (widget && widget !== activeWidget && widget !== pendingWidget) {
    destroy(widget);
    return;
  }

  activeGeneration += 1;
  const previousActive = activeWidget;
  const previousPending = pendingWidget;
  activeWidget = null;
  activeConfig = null;
  pendingWidget = null;
  destroy(previousActive);
  if (previousPending !== previousActive) {
    destroy(previousPending);
  }
}

export async function activatePandaChatWidget(
  session: PandaChatSession,
): Promise<PandaChatWidget | null> {
  destroyActivePandaChatWidget();
  const generation = activeGeneration;
  const factory = await ensureLoader(session);
  if (generation !== activeGeneration) {
    return null;
  }

  const widget = factory.create();
  if (generation !== activeGeneration) {
    destroy(widget);
    return null;
  }
  pendingWidget = widget;

  try {
    await widget.init({
      publicKey: session.publicKey,
      baseUrl: session.baseUrl,
      launcher: true,
      styleNonce: getCspNonce() ?? undefined,
    });
    if (!ownsPendingWidget(widget, generation)) {
      return null;
    }

    const authState = await authenticateWidget(widget, session.identityToken);
    if (!ownsPendingWidget(widget, generation)) {
      return null;
    }
    if (authState.auth !== "authenticated") {
      throw new Error("Panda Chat did not enter the authenticated state");
    }

    pendingWidget = null;
    activeWidget = widget;
    const { baseUrl, publicKey, issuer } = session;
    activeConfig = { baseUrl, publicKey, issuer };
    return widget;
  } catch (error) {
    if (!ownsPendingWidget(widget, generation)) {
      return null;
    }
    pendingWidget = null;
    destroy(widget);
    throw error;
  }
}

export async function refreshPandaChatWidget(
  widget: PandaChatWidget,
  session: PandaChatSession,
) {
  if (widget !== activeWidget) {
    return false;
  }
  if (
    activeConfig?.baseUrl !== session.baseUrl ||
    activeConfig.publicKey !== session.publicKey ||
    activeConfig.issuer !== session.issuer
  ) {
    destroyActivePandaChatWidget(widget);
    return false;
  }
  try {
    const state = await authenticateWidget(widget, session.identityToken);
    if (widget !== activeWidget) {
      return false;
    }
    if (state.auth !== "authenticated") {
      throw new Error("Panda Chat token refresh was rejected");
    }
    return true;
  } catch {
    if (widget === activeWidget) {
      destroyActivePandaChatWidget(widget);
    }
    return false;
  }
}

export async function testPandaChatConnection(session: PandaChatSession) {
  destroyActivePandaChatWidget();
  const generation = activeGeneration;
  const factory = await ensureLoader(session);
  if (generation !== activeGeneration) {
    return;
  }

  const widget = factory.create();
  if (generation !== activeGeneration) {
    destroy(widget);
    return;
  }
  pendingWidget = widget;

  try {
    await widget.init({
      publicKey: session.publicKey,
      baseUrl: session.baseUrl,
      launcher: false,
      styleNonce: getCspNonce() ?? undefined,
    });
    if (!ownsPendingWidget(widget, generation)) {
      return;
    }

    const state = await authenticateWidget(widget, session.identityToken);
    if (!ownsPendingWidget(widget, generation)) {
      return;
    }
    if (state.auth !== "authenticated") {
      throw new Error("Panda Chat authentication was rejected");
    }
  } finally {
    if (pendingWidget === widget) {
      pendingWidget = null;
      destroy(widget);
    }
  }
}

export const PANDA_CHAT_CONFIG_CHANGED = "panda-chat-config-changed";
