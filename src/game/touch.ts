/** shared touch-control state, written by TouchControls, read by GameCanvas */
export const touchState = {
  /** device supports touch (set once at app start) */
  enabled: false,
  throttle: 0, // -1..1 (left stick, up = forward)
  steer: 0,    // -1..1 (left stick, right = turn right)
  fire: false, // fire button held
  /** right stick vector for turret aim (null = not touching) */
  aimStick: null as { x: number; y: number } | null,
  sniper: false, // sniper-scope toggle
};
