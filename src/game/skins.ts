export interface Skin {
  id: string;
  name: string;
  hull: string;
  turret: string;
  accent: string; // aim ring / tracer tint
}

/** WoT-flavored nation paints */
export const SKINS: Skin[] = [
  { id: 'soviet',  name: '苏系军绿', hull: '#4f5a3c', turret: '#454f34', accent: '#d8e25a' },
  { id: 'german',  name: '德系灰',   hull: '#5d6165', turret: '#515559', accent: '#a8d8f0' },
  { id: 'us',      name: '美系沙褐', hull: '#7d6f4c', turret: '#6e6244', accent: '#f0d890' },
  { id: 'british', name: '英系青铜', hull: '#5f5b42', turret: '#52503a', accent: '#d0c870' },
  { id: 'french',  name: '法系蓝灰', hull: '#55687a', turret: '#4a5a6a', accent: '#8fc8f0' },
  { id: 'china',   name: '中系墨绿', hull: '#3f5240', turret: '#364738', accent: '#98e0a8' },
];

export const DEFAULT_SKIN = SKINS[0];

export function skinById(id: string | null): Skin {
  return SKINS.find((s) => s.id === id) ?? DEFAULT_SKIN;
}
