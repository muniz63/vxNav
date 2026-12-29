// Shared motion parameters. Category/search switching is instant by
// design (no layout animation); only micro-interactions animate, and
// they must honour useReducedMotion() via this zero-duration transition.
export const noMotionTransition = { duration: 0 };
