/**
 * 產生簡單且可讀的 id（用於 run / usage event）。
 * 不依賴外部套件，避免增加 bundle。
 */
export const createId = (prefix: string) => {
  const rand = Math.random().toString(16).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
};

