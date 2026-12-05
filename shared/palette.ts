export interface TeamColorSpec {
  id: string;
  name: string;
  hex: string;
  inkHex: string;
  softBg: string;
  borderHex: string;
}

export const TEAM_PALETTE: readonly TeamColorSpec[] = [
  {
    id: 'naija-emerald',
    name: 'Naija Emerald',
    hex: '#059669',
    inkHex: '#FFFFFF',
    softBg: '#ECFDF5',
    borderHex: '#A7F3D0',
  },
  {
    id: 'lagos-yellow',
    name: 'Lagos Yellow',
    hex: '#EAB308',
    inkHex: '#1C1917',
    softBg: '#FEFCE8',
    borderHex: '#FDE047',
  },
  {
    id: 'zobo-red',
    name: 'Zobo Red',
    hex: '#DC2626',
    inkHex: '#FFFFFF',
    softBg: '#FEF2F2',
    borderHex: '#FECACA',
  },
  {
    id: 'adire-indigo',
    name: 'Adire Indigo',
    hex: '#3730A3',
    inkHex: '#FFFFFF',
    softBg: '#EEF2FF',
    borderHex: '#C7D2FE',
  },
  {
    id: 'jollof-orange',
    name: 'Jollof Orange',
    hex: '#EA580C',
    inkHex: '#FFFFFF',
    softBg: '#FFF7ED',
    borderHex: '#FED7AA',
  },
  {
    id: 'calabar-teal',
    name: 'Calabar Teal',
    hex: '#0D9488',
    inkHex: '#FFFFFF',
    softBg: '#F0FDFA',
    borderHex: '#99F6E4',
  },
  {
    id: 'benin-terracotta',
    name: 'Benin Terracotta',
    hex: '#9A3412',
    inkHex: '#FFFFFF',
    softBg: '#FFF1EB',
    borderHex: '#FDBA74',
  },
  {
    id: 'kano-purple',
    name: 'Kano Royal Purple',
    hex: '#7E22CE',
    inkHex: '#FFFFFF',
    softBg: '#FAF5FF',
    borderHex: '#E9D5FF',
  },
  {
    id: 'lekki-cobalt',
    name: 'Lekki Cobalt',
    hex: '#2563EB',
    inkHex: '#FFFFFF',
    softBg: '#EFF6FF',
    borderHex: '#BFDBFE',
  },
  {
    id: 'asooke-magenta',
    name: 'Aso-Oke Magenta',
    hex: '#BE185D',
    inkHex: '#FFFFFF',
    softBg: '#FDF2F8',
    borderHex: '#FBCFE8',
  },
] as const;

export function getTeamColor(colorId: string): TeamColorSpec {
  return TEAM_PALETTE.find((c) => c.id === colorId) ?? TEAM_PALETTE[0];
}

export function isValidColorId(colorId: string): boolean {
  return TEAM_PALETTE.some((c) => c.id === colorId);
}

/**
 * Colours must be unique across teams until all 10 palette colours are in use.
 * Once all 10 palette colours are used by existing teams, any colour may repeat
 * (with distinct team names still enforced).
 */
export function getAvailableColorIds(usedColorIds: string[]): {
  availableIds: string[];
  paletteExhausted: boolean;
} {
  const usedSet = new Set(usedColorIds);
  const unused = TEAM_PALETTE.filter((c) => !usedSet.has(c.id)).map((c) => c.id);
  if (unused.length > 0) {
    return { availableIds: unused, paletteExhausted: false };
  }
  return {
    availableIds: TEAM_PALETTE.map((c) => c.id),
    paletteExhausted: true,
  };
}
