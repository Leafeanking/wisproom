import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  Send,
  ShieldAlert,
  X,
  XCircle,
} from "lucide-react";
import {
  DEFAULT_RELAY_MAX_REQUESTS,
  TEST_IDS,
  type ProviderId,
} from "../../shared/contracts";
import {
  fetchAvailableModels,
  testProviderConnectivity,
} from "../ai/models";
import {
  clearVault,
  executeVaultFetch,
  getVaultMetadata,
  hasVaultCredentials,
  setVaultCredentials,
} from "../vault/key-vault";

const PROVIDER_DEFAULTS: Record<
  ProviderId,
  { label: string; baseUrl: string; model: string }
> = {
  openai: {
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o",
  },
  openrouter: {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "anthropic/claude-3.7-sonnet",
  },
  gemini: {
    label: "Google Gemini (OpenAI Compat)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
  },
  anthropic: {
    label: "Anthropic (Native Messages)",
    baseUrl: "https://api.anthropic.com/v1",
    model: "claude-sonnet-4-20250514",
  },
  ollama: {
    label: "Local Ollama",
    baseUrl: "http://localhost:11434/v1",
    model: "qwen2.5-coder:7b",
  },
  custom: {
    label: "Custom (OpenAI-Compatible)",
    baseUrl: "",
    model: "",
  },
};

interface ByokModalProps {
  open: boolean;
  initialRelayEnabled: boolean;
  initialBudget: number;
  onClose: () => void;
  onSaveVault: (relayEnabled: boolean, budget: number) => void;
  onClearVault: () => void;
}

export function ByokModal({
  open,
  initialRelayEnabled,
  initialBudget,
  onClose,
  onSaveVault,
  onClearVault,
}: ByokModalProps) {
  const existingMeta = getVaultMetadata();
  const [provider, setProvider] = useState<ProviderId>(
    existingMeta?.provider ?? "openai"
  );
  const [baseUrl, setBaseUrl] = useState<string>(
    existingMeta?.baseUrl ?? PROVIDER_DEFAULTS.openai.baseUrl
  );
  const [model, setModel] = useState<string>(
    existingMeta?.model ?? PROVIDER_DEFAULTS.openai.model
  );
  const [relayEnabled, setRelayEnabled] = useState<boolean>(initialRelayEnabled);
  const [budget, setBudget] = useState<number>(
    initialBudget || DEFAULT_RELAY_MAX_REQUESTS
  );

  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [testingConnection, setTestingConnection] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // Raw API key stays strictly uncontrolled in a DOM ref and module closure — never React state
  const keyInputRef = useRef<HTMLInputElement | null>(null);
  const baseUrlRef = useRef(baseUrl);
  baseUrlRef.current = baseUrl;
  const userEditedModelRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const testAbortRef = useRef<AbortController | null>(null);

  const cancelPendingModelFetch = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (fetchAbortRef.current) {
      fetchAbortRef.current.abort();
      fetchAbortRef.current = null;
    }
    setLoadingModels(false);
  }, []);

  const cancelConnectionTest = useCallback(() => {
    if (testAbortRef.current) {
      testAbortRef.current.abort();
      testAbortRef.current = null;
    }
    setTestingConnection(false);
  }, []);

  const loadModelsNow = useCallback(
    async (targetProvider: ProviderId, targetBaseUrl: string) => {
      const rawKey = keyInputRef.current?.value.trim() ?? "";
      const allowKeyless =
        targetProvider === "ollama" || targetProvider === "custom";
      if (!allowKeyless && rawKey.length === 0) {
        return;
      }
      if (targetBaseUrl.trim().length === 0) {
        return;
      }

      if (fetchAbortRef.current) {
        fetchAbortRef.current.abort();
      }
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      setLoadingModels(true);
      setModelsError(null);

      try {
        const models = await fetchAvailableModels({
          provider: targetProvider,
          baseUrl: targetBaseUrl,
          apiKey: rawKey,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        setAvailableModels(models);
        if (models.length > 0 && !userEditedModelRef.current) {
          setModel((current) =>
            models.includes(current) ? current : models[0]
          );
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setAvailableModels([]);
        setModelsError(
          err instanceof Error ? err.message : "Could not load models"
        );
      } finally {
        if (fetchAbortRef.current === controller) {
          fetchAbortRef.current = null;
          setLoadingModels(false);
        }
      }
    },
    []
  );

  const scheduleModelFetch = useCallback(
    (targetProvider: ProviderId, targetBaseUrl: string) => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        void loadModelsNow(targetProvider, targetBaseUrl);
      }, 500);
    },
    [loadModelsNow]
  );

  useEffect(() => {
    if (!open) {
      cancelPendingModelFetch();
      cancelConnectionTest();
      setTestResult(null);
      setValidationError(null);
      return;
    }

    const meta = getVaultMetadata();
    if (meta) {
      setProvider(meta.provider);
      setBaseUrl(meta.baseUrl);
      setModel(meta.model);
      userEditedModelRef.current = meta.model.trim().length > 0;
    }
    setValidationError(null);

    const onKeyDown = (ev: globalThis.KeyboardEvent) => {
      if (ev.key === "Escape") {
        cancelPendingModelFetch();
        cancelConnectionTest();
        if (keyInputRef.current) {
          keyInputRef.current.value = "";
        }
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      cancelPendingModelFetch();
      cancelConnectionTest();
    };
  }, [open, onClose, cancelPendingModelFetch, cancelConnectionTest]);

  useEffect(() => {
    if (open && provider === "ollama") {
      void loadModelsNow(provider, baseUrlRef.current);
    }
  }, [open, provider, loadModelsNow]);

  if (!open) return null;

  const handleTestConnection = async () => {
    cancelConnectionTest();
    const rawKey = keyInputRef.current?.value.trim() ?? "";
    const savedMeta = getVaultMetadata();
    const normalizedInputBase = baseUrl
      .trim()
      .replace(/\/+$/, "")
      .replace(/\/(?:chat\/completions|messages|models)$/i, "");
    const canUseSavedVault =
      rawKey.length === 0 &&
      hasVaultCredentials() &&
      savedMeta?.provider === provider &&
      savedMeta?.baseUrl === normalizedInputBase;

    const allowKeyless = provider === "ollama" || provider === "custom";
    if (rawKey.length === 0 && !canUseSavedVault && !allowKeyless) {
      setTestResult({
        ok: false,
        message: "Enter an API key first (or save one in RAM).",
      });
      return;
    }

    const controller = new AbortController();
    testAbortRef.current = controller;
    setTestingConnection(true);
    setTestResult(null);

    try {
      const res = await testProviderConnectivity({
        provider,
        baseUrl,
        model,
        apiKey: rawKey,
        ...(canUseSavedVault ? { useVaultFetch: executeVaultFetch } : {}),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setTestResult({
        ok: true,
        message: `Connected (${res.latencyMs}ms): "${res.reply}"`,
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "Connection test failed",
      });
    } finally {
      if (testAbortRef.current === controller) {
        testAbortRef.current = null;
        setTestingConnection(false);
      }
    }
  };

  const handleProviderChange = (nextProvider: ProviderId) => {
    cancelPendingModelFetch();
    cancelConnectionTest();
    const nextUrl = PROVIDER_DEFAULTS[nextProvider].baseUrl;
    setProvider(nextProvider);
    setBaseUrl(nextUrl);
    setModel(PROVIDER_DEFAULTS[nextProvider].model);
    userEditedModelRef.current = false;
    setAvailableModels([]);
    setModelsError(null);
    setTestResult(null);
    setValidationError(null);
  };

  const wipeInput = () => {
    if (keyInputRef.current) {
      keyInputRef.current.value = "";
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    cancelPendingModelFetch();
    cancelConnectionTest();
    const rawKey = keyInputRef.current?.value.trim() ?? "";

    try {
      setVaultCredentials({
        key: rawKey,
        provider,
        baseUrl,
        model,
      });
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : "Invalid BYOK configuration."
      );
      return;
    }

    setValidationError(null);
    wipeInput();
    onSaveVault(
      relayEnabled,
      Math.max(1, Number(budget) || DEFAULT_RELAY_MAX_REQUESTS)
    );
    onClose();
  };

  const handleClear = () => {
    cancelPendingModelFetch();
    cancelConnectionTest();
    wipeInput();
    clearVault();
    setAvailableModels([]);
    setModelsError(null);
    setTestResult(null);
    userEditedModelRef.current = false;
    onClearVault();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="byok-modal-title"
        data-testid={TEST_IDS.byokModal}
        className="w-full max-w-md rounded-xl bg-neutral-900 border border-neutral-800 shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-sky-400" />
            <h2
              id="byok-modal-title"
              className="text-sm font-semibold text-neutral-100"
            >
              BYOK Key Vault (RAM-Only)
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close BYOK modal"
            onClick={() => {
              cancelPendingModelFetch();
              wipeInput();
              onClose();
            }}
            className="p-1 rounded hover:bg-neutral-800 text-neutral-400 hover:text-neutral-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="rounded-lg bg-sky-500/10 border border-sky-500/20 p-3 text-sky-200 flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-sky-400" />
            <p className="leading-relaxed">
              Your API key is kept strictly inside an unexported browser RAM
              closure and wiped immediately on refresh or tab close.
            </p>
          </div>

          <label className="block space-y-1">
            <span className="text-neutral-300 font-medium">Provider</span>
            <select
              name="provider"
              data-testid={TEST_IDS.byokProviderSelect}
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value as ProviderId)}
              className="w-full rounded-md bg-neutral-950 border border-neutral-800 px-3 py-2 text-neutral-100 focus:outline-none focus:border-sky-500"
            >
              {(Object.keys(PROVIDER_DEFAULTS) as ProviderId[]).map((id) => (
                <option key={id} value={id}>
                  {PROVIDER_DEFAULTS[id].label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-neutral-300 font-medium">
              Pinned Base URL
            </span>
            <input
              type="url"
              name="baseUrl"
              required
              data-testid={TEST_IDS.byokBaseUrlInput}
              placeholder="https://api.your-provider.com/v1"
              value={baseUrl}
              onChange={(e) => {
                setBaseUrl(e.target.value);
                setTestResult(null);
                setValidationError(null);
              }}
              className="w-full rounded-md bg-neutral-950 border border-neutral-800 px-3 py-2 font-mono text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:border-sky-500"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-neutral-300 font-medium">API Key</span>
            <input
              ref={keyInputRef}
              type="password"
              name="apiKey"
              autoComplete="off"
              defaultValue=""
              data-testid={TEST_IDS.byokApiKeyInput}
              placeholder="sk-... (never persisted)"
              onChange={() => {
                if (validationError) setValidationError(null);
              }}
              className="w-full rounded-md bg-neutral-950 border border-neutral-800 px-3 py-2 font-mono text-neutral-100 focus:outline-none focus:border-sky-500"
            />
          </label>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="byok-model-input"
                className="text-neutral-300 font-medium"
              >
                Model
              </label>
              <button
                type="button"
                onClick={() => void loadModelsNow(provider, baseUrl)}
                disabled={loadingModels}
                className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 disabled:opacity-50 cursor-pointer"
              >
                {loadingModels ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                <span>{loadingModels ? "Pulling models…" : "Refresh models"}</span>
              </button>
            </div>

            {availableModels.length > 0 && (
              <select
                name="availableModels"
                aria-label="Available models"
                value={availableModels.includes(model) ? model : ""}
                onChange={(e) => {
                  if (e.target.value) {
                    userEditedModelRef.current = true;
                    setModel(e.target.value);
                  }
                }}
                className="w-full rounded-md bg-neutral-950 border border-neutral-800 px-3 py-2 font-mono text-neutral-100 focus:outline-none focus:border-sky-500"
              >
                {!availableModels.includes(model) && (
                  <option value="">Select pulled model ({availableModels.length})…</option>
                )}
                {availableModels.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            )}

            <input
              id="byok-model-input"
              name="model"
              type="text"
              required
              list="byok-available-models"
              data-testid={TEST_IDS.byokModelInput}
              placeholder="Auto-pulled or enter model ID"
              value={model}
              onChange={(e) => {
                userEditedModelRef.current = true;
                setModel(e.target.value);
                setTestResult(null);
                setValidationError(null);
              }}
              className="w-full rounded-md bg-neutral-950 border border-neutral-800 px-3 py-2 font-mono text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:border-sky-500"
            />
            <datalist id="byok-available-models">
              {availableModels.map((id) => (
                <option key={id} value={id} />
              ))}
            </datalist>

            {modelsError && (
              <p className="text-[11px] text-neutral-500">
                Auto-pull unavailable ({modelsError}); enter model ID manually.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => void handleTestConnection()}
              disabled={testingConnection}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-700 bg-neutral-950 hover:bg-neutral-800 text-neutral-200 disabled:opacity-50 cursor-pointer"
            >
              {testingConnection ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
              ) : (
                <Send className="h-3.5 w-3.5 text-sky-400" />
              )}
              <span>
                {testingConnection
                  ? 'Sending "hello"…'
                  : 'Test Connection (send "hello")'}
              </span>
            </button>

            {testResult && (
              <div
                className={`rounded-md px-3 py-2 flex items-start gap-2 text-[11px] border ${
                  testResult.ok
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-200"
                }`}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-400" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-rose-400" />
                )}
                <span className="break-words">{testResult.message}</span>
              </div>
            )}
          </div>

          <div className="pt-1 border-t border-neutral-800 space-y-3">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                name="relayEnabled"
                data-testid={TEST_IDS.byokRelayCheckbox}
                checked={relayEnabled}
                onChange={(e) => setRelayEnabled(e.target.checked)}
                className="rounded border-neutral-700 bg-neutral-950 text-sky-500"
              />
              <span className="text-neutral-200 font-medium">
                Power AI for room (Opt-in Tab Relay)
              </span>
            </label>

            <label className="flex items-center justify-between gap-3">
              <span className="text-neutral-400">Max relayed requests</span>
              <input
                type="number"
                name="relayBudget"
                min={1}
                max={100}
                data-testid={TEST_IDS.byokBudgetInput}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="w-24 rounded-md bg-neutral-950 border border-neutral-800 px-2.5 py-1 font-mono text-neutral-100"
              />
            </label>

            <p className="text-[11px] leading-relaxed text-neutral-400">
              Enabling Tab Relay lets room participants submit prompts and
              workspace tool calls billed to your API key up to this cap (your
              key never leaves tab RAM). You are responsible for relayed usage
              under your provider&apos;s terms and our{" "}
              <a
                href="/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-400 hover:text-sky-300 underline"
              >
                Terms
              </a>{" "}
              and{" "}
              <a
                href="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-400 hover:text-sky-300 underline"
              >
                Privacy Policy
              </a>
              .
            </p>
          </div>

          {validationError && (
            <div
              data-testid={TEST_IDS.byokValidationError}
              role="alert"
              className="rounded-md px-3 py-2 bg-rose-500/10 border border-rose-500/30 text-rose-200 text-[11px]"
            >
              {validationError}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              data-testid={TEST_IDS.byokClearBtn}
              onClick={handleClear}
              className="px-3 py-1.5 rounded-md border border-rose-500/30 text-rose-300 hover:bg-rose-500/10 cursor-pointer"
            >
              Clear Vault
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  cancelPendingModelFetch();
                  wipeInput();
                  onClose();
                }}
                className="px-3 py-1.5 rounded-md border border-neutral-700 text-neutral-300 hover:bg-neutral-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid={TEST_IDS.byokSaveBtn}
                className="px-4 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-neutral-950 font-semibold cursor-pointer"
              >
                Save in RAM
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
