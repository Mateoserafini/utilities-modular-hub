export const MODULE_KEYS = ['expenses', 'habits', 'splits'] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];
