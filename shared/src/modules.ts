export const MODULE_KEYS = [
  'expenses',
  'habits',
  'splits',
  'payments',
  'reminders',
  'groups',
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];
