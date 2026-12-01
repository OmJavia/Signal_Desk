/** Motion tokens (spec §12). Animate transform and opacity only. */
export const duration = { fast: 0.12, base: 0.18, slow: 0.24 } as const;
export const ease = [0.2, 0, 0, 1] as const;
export const spring = { type: "spring", stiffness: 420, damping: 38, mass: 0.8 } as const;

export const fadeRise = (distance = 4) => ({
  initial: { opacity: 0, y: distance },
  animate: { opacity: 1, y: 0 },
  transition: { duration: duration.base, ease },
});
