/// <reference types="vite/client" />

declare module "@shared/preferences.json" {
  const specs: Array<{
    key: string;
    section: string;
    type: string;
    options?: Array<{ value: string | number | boolean }>;
    scale?: number;
    unit?: string;
    min?: number;
    max?: number;
    step?: number;
    secret?: boolean;
    readonly?: boolean;
    danger?: boolean;
  }>;
  export default specs;
}

declare module "@shared/locales/preferences.en.json" {
  const dict: Record<string, unknown>;
  export default dict;
}

declare module "@shared/locales/preferences.zh-CN.json" {
  const dict: Record<string, unknown>;
  export default dict;
}
