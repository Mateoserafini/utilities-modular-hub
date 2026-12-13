export const MODULE_KEYS = ['expenses', 'habits', 'splits', 'payments'] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];
