// Thin wrapper around the Electron preload bridge (window.researchAPI).

type ResearchAPI = Window["researchAPI"];
type AsyncResearchMethod = {
  [K in keyof ResearchAPI]: ResearchAPI[K] extends (...args: any[]) => Promise<any> ? K : never;
}[keyof ResearchAPI];

const BRIDGE_HINT =
  "Electron IPC bridge is unavailable. Restart the app. If it keeps happening, rebuild the app and relaunch it.";

function normalizeError(channel: string, error: unknown): Error {
  if (error instanceof Error && !error.message.includes("sendWithPromise")) {
    // Electron wraps main-process errors as "Error invoking remote method 'x': Error: message".
    const message = error.message.replace(/^Error invoking remote method '[^']+':\s*(?:\w*Error:\s*)?/, "");
    return message === error.message ? error : new Error(message);
  }
  return new Error(`Failed to call Electron IPC channel "${channel}". ${BRIDGE_HINT}`);
}

async function waitForBridge(maxWaitMs = 5000): Promise<ResearchAPI> {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    if (typeof window !== "undefined" && window.researchAPI) {
      return window.researchAPI;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`${BRIDGE_HINT} (waited ${maxWaitMs}ms)`);
}

export async function api<K extends AsyncResearchMethod>(
  method: K,
  ...args: Parameters<ResearchAPI[K]>
): Promise<Awaited<ReturnType<ResearchAPI[K]>>> {
  try {
    const bridge = await waitForBridge();
    const handler = bridge[method] as (...params: Parameters<ResearchAPI[K]>) => ReturnType<ResearchAPI[K]>;
    return await handler(...args);
  } catch (error) {
    console.error(`[api] ${String(method)} failed:`, error);
    throw normalizeError(String(method), error);
  }
}

export function onMenuEvent(channel: string, callback: (...args: unknown[]) => void): () => void {
  try {
    if (!window.researchAPI) throw new Error(BRIDGE_HINT);
    return window.researchAPI.onMenuEvent(channel, callback);
  } catch (error) {
    console.error(normalizeError(channel, error));
    return () => undefined;
  }
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
