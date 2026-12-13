export const TAB_POSITIONS = {
  sidebar: 'In sidebar', vertical: 'Vertical strip', top: 'Top', bottom: 'Bottom',
} as const;

export type TabPosition = keyof typeof TAB_POSITIONS;

export function tabPosition(value: unknown): TabPosition {
  return value === 'vertical' || value === 'top' || value === 'bottom' ? value : 'sidebar';
}
