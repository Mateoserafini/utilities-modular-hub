export const MODULE_KEYS = ['expenses', 'habits'] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];
