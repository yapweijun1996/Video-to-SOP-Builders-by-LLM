import { useEffect, useMemo, useState } from "react";
import { STORAGE_KEYS } from "../constants/storageKeys";

interface ApiKeyState {
  userApiKey: string;
  setUserApiKey: (key: string) => void;
  preferUserKey: boolean;
  setPreferUserKey: (prefer: boolean) => void;
  rememberUserKey: boolean;
  setRememberUserKey: (remember: boolean) => void;
  showKeyModal: boolean;
  setShowKeyModal: (show: boolean) => void;
  useUserKey: boolean;
  effectiveApiKey: string | undefined;
  isKeyReady: boolean;
}

/**
 * 集中管理 API Key：
 * - 預設只存在 sessionStorage（刷新仍可用，但關掉分頁就消失）
 * - 勾選「記住此 Key」才會存到 localStorage（刷新後仍保留）
 */
export function useApiKeyState(envApiKey: string | undefined): ApiKeyState {
  const [userApiKey, setUserApiKey] = useState("");
  const [preferUserKey, setPreferUserKey] = useState(false);
  const [rememberUserKey, setRememberUserKey] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);

  const useUserKey = !envApiKey || preferUserKey;
  const effectiveApiKey = useUserKey ? userApiKey : envApiKey;
  const isKeyReady = Boolean(effectiveApiKey && effectiveApiKey.length > 0);

  // Hydrate from storage (single place to avoid duplicated hardcode & try/catch).
  useEffect(() => {
    try {
      const savedPreferRaw = localStorage.getItem(STORAGE_KEYS.preferUserKey);
      const savedPrefer = savedPreferRaw === "true";
      if (savedPreferRaw !== null) setPreferUserKey(savedPrefer);

      const savedRememberRaw = localStorage.getItem(STORAGE_KEYS.rememberUserApiKey);
      const remember = savedRememberRaw === "true";
      setRememberUserKey(remember);

      const savedKey =
        (remember ? localStorage.getItem(STORAGE_KEYS.userApiKeyLocal) : null) ??
        sessionStorage.getItem(STORAGE_KEYS.userApiKeySession) ??
        "";

      if (savedKey) setUserApiKey(savedKey);

      // 如果「需要使用 user key」但目前沒有 key，就直接彈窗，避免使用者卡住。
      const needsUserKey = !envApiKey || savedPrefer;
      if (needsUserKey && !savedKey) setShowKeyModal(true);
    } catch {
      if (!envApiKey) setShowKeyModal(true);
    }
  }, [envApiKey]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.preferUserKey, String(preferUserKey));
    } catch {
      // Ignore storage errors.
    }
  }, [preferUserKey]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.rememberUserApiKey, String(rememberUserKey));
    } catch {
      // Ignore storage errors.
    }
  }, [rememberUserKey]);

  useEffect(() => {
    try {
      if (userApiKey) sessionStorage.setItem(STORAGE_KEYS.userApiKeySession, userApiKey);
      else sessionStorage.removeItem(STORAGE_KEYS.userApiKeySession);

      if (rememberUserKey) {
        if (userApiKey) localStorage.setItem(STORAGE_KEYS.userApiKeyLocal, userApiKey);
        else localStorage.removeItem(STORAGE_KEYS.userApiKeyLocal);
      } else {
        localStorage.removeItem(STORAGE_KEYS.userApiKeyLocal);
      }
    } catch {
      // Ignore storage errors.
    }
  }, [userApiKey, rememberUserKey]);

  // When user explicitly chooses "User Key", ensure the config modal is visible if key missing.
  useEffect(() => {
    if (preferUserKey && !userApiKey) setShowKeyModal(true);
  }, [preferUserKey, userApiKey]);

  return useMemo(
    () => ({
      userApiKey,
      setUserApiKey,
      preferUserKey,
      setPreferUserKey,
      rememberUserKey,
      setRememberUserKey,
      showKeyModal,
      setShowKeyModal,
      useUserKey,
      effectiveApiKey,
      isKeyReady,
    }),
    [
      effectiveApiKey,
      isKeyReady,
      preferUserKey,
      rememberUserKey,
      showKeyModal,
      useUserKey,
      userApiKey,
    ]
  );
}

