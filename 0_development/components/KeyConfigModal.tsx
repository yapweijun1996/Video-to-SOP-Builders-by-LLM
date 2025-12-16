import React from "react";
import { Settings, Minimize, Check, ShieldCheck, Key, Lock } from "lucide-react";
import clsx from "clsx";

interface KeyConfigModalProps {
  showKeyModal: boolean;
  setShowKeyModal: (show: boolean) => void;
  isKeyReady: boolean;
  useUserKey: boolean;
  envApiKey: string | undefined;
  setPreferUserKey: (prefer: boolean) => void;
  userApiKey: string;
  setUserApiKey: (key: string) => void;
  rememberUserKey: boolean;
  setRememberUserKey: (remember: boolean) => void;
}

export const KeyConfigModal: React.FC<KeyConfigModalProps> = ({
  showKeyModal,
  setShowKeyModal,
  isKeyReady,
  useUserKey,
  envApiKey,
  setPreferUserKey,
  userApiKey,
  setUserApiKey,
  rememberUserKey,
  setRememberUserKey,
}) => {
  if (!showKeyModal) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-6 max-w-md w-full">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Settings className="text-brand-500" size={24} /> API Configuration
          </h2>
          {isKeyReady && (
            <button onClick={() => setShowKeyModal(false)} className="text-slate-500 hover:text-white">
              <Minimize size={18} />
            </button>
          )}
        </div>

        <div className="space-y-6">
          {/* Option 1: App Key */}
          <div
            className={clsx(
              "relative p-4 rounded-lg border transition-all",
              !useUserKey ? "bg-slate-800 border-brand-500" : "bg-slate-900 border-slate-800 opacity-60"
            )}
          >
            {!useUserKey && (
              <div className="absolute -top-2 -right-2 bg-brand-500 text-white rounded-full p-0.5">
                <Check size={12} />
              </div>
            )}
            <div className="flex items-start gap-3">
              <div className="mt-1">
                <ShieldCheck className={envApiKey ? "text-green-500" : "text-slate-600"} size={20} />
              </div>
              <div className="flex-1">
                <div className="flex justify-between items-center">
                  <h3 className="font-semibold text-sm text-white">App-Managed Key</h3>
                  {envApiKey && (
                    <button
                      onClick={() => setPreferUserKey(false)}
                      disabled={!useUserKey}
                      className={clsx(
                        "text-xs px-2 py-0.5 rounded border",
                        !useUserKey
                          ? "bg-green-500/20 border-green-500 text-green-300"
                          : "border-slate-600 text-slate-400 hover:text-white hover:border-slate-400"
                      )}
                    >
                      {!useUserKey ? "Active" : "Select"}
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  {envApiKey
                    ? "Securely loaded from environment settings."
                    : "No API key found in application environment."}
                </p>
              </div>
            </div>
          </div>

          {/* Option 2: User Key */}
          <div
            className={clsx(
              "relative p-4 rounded-lg border transition-all",
              useUserKey ? "bg-slate-800 border-brand-500" : "bg-slate-900 border-slate-800"
            )}
          >
            {useUserKey && (
              <div className="absolute -top-2 -right-2 bg-brand-500 text-white rounded-full p-0.5">
                <Check size={12} />
              </div>
            )}

            <div className="flex items-start gap-3 mb-3">
              <div className="mt-1">
                <Key className={useUserKey ? "text-brand-400" : "text-slate-500"} size={20} />
              </div>
              <div className="flex-1">
                <div className="flex justify-between items-center">
                  <h3 className="font-semibold text-sm text-white">User-Provided Key</h3>
                  <button
                    onClick={() => setPreferUserKey(true)}
                    disabled={useUserKey}
                    className={clsx(
                      "text-xs px-2 py-0.5 rounded border",
                      useUserKey
                        ? "bg-brand-500/20 border-brand-500 text-brand-300"
                        : "border-slate-600 text-slate-400 hover:text-white hover:border-slate-400"
                    )}
                  >
                    {useUserKey ? "Active" : "Select"}
                  </button>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  使用你的 Google GenAI API key。可選擇是否在此裝置記住（避免刷新後重填）。
                </p>
              </div>
            </div>

            {useUserKey && (
              <div className="pl-8">
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 text-slate-500" size={14} />
                  <input
                    type="password"
                    value={userApiKey}
                    onChange={(e) => setUserApiKey(e.target.value)}
                    placeholder="Paste AIza key here..."
                    className="w-full bg-slate-950 border border-slate-700 rounded py-2 pl-9 pr-3 text-sm focus:border-brand-500 outline-none transition-colors"
                  />
                </div>

                <label className="mt-3 flex items-center gap-2 text-xs text-slate-400 select-none">
                  <input
                    type="checkbox"
                    checked={rememberUserKey}
                    onChange={(e) => setRememberUserKey(e.target.checked)}
                    className="h-4 w-4 accent-brand-500"
                  />
                  記住此 Key（儲存在瀏覽器本機，勿在公用電腦啟用）
                </label>
                <div className="mt-2 text-center">
                  <a
                    href="https://aistudio.google.com/app/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[10px] text-brand-400 hover:underline"
                  >
                    Get a free key from Google AI Studio
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-slate-800 flex justify-end gap-3">
          {isKeyReady && (
            <button
              onClick={() => setShowKeyModal(false)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-sm rounded transition-colors"
            >
              Close
            </button>
          )}
          <button
            onClick={() => setShowKeyModal(false)}
            disabled={!isKeyReady}
            className="px-6 py-2 bg-brand-600 hover:bg-brand-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold rounded shadow-lg shadow-brand-900/20 transition-all"
          >
            {isKeyReady ? "Save & Continue" : "Enter Key to Continue"}
          </button>
        </div>
      </div>
    </div>
  );
};
