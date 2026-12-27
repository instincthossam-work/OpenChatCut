import type {
  MotionCaptionAlign, MotionCaptionBoxOpacity, MotionCaptionLift, MotionCaptionWidth, MotionCaptionColor, MotionCaptionOutline, MotionCaptionPosition, MotionCaptionShadow, MotionCaptionSize, MotionLogoPosition,
  MotionLogoSize, MotionRatio,
} from './motion';

/**
 * Live preview of the burned-caption look, mirroring the ASS style the
 * server renders in server/plugins/motion-video.ts (buildMotionAss):
 * same size factors (fraction of frame width), same margins (6% of
 * width sideways, 9% of height top/bottom), same colours (ASS
 * &HAABBGGRR decoded to hex; navy flips its outline/box to white).
 * Keep the numbers in sync with that function — caption-preview.verify
 * pins them so a server-side change cannot silently drift the preview.
 */
export interface CaptionPreviewStyle {
  /** CSS aspect-ratio for the frame, e.g. '9 / 16'. */
  aspectRatio: string;
  /** Font size as % of frame width (use with container query units). */
  fontSizeCqw: number;
  color: string;
  outlineColor: string;
  /** Outline width as a fraction of font size (em) for the CSS
   * text-shadow stand-in: normal 0.05em is the original preview,
   * light/strong scale it by the server's 0.5/1.75 outline factors.
   * Boxed captions scale their box padding by the same ratio. */
  outlineEm: number;
  /** Drop-shadow offset as a fraction of font size (em), mirroring
   * the server's ASS Shadow depth (light fontSize/25, strong
   * fontSize/12; none = 0, the original preview). Drawn down-right
   * in semi-transparent black like the ASS BackColour. */
  shadowEm: number;
  /** Box colour when boxed (rgba at the chosen box opacity; solid is
   * the original opaque hex), else null (outline-only look). */
  boxColor: string | null;
  /** Flex alignment placing the caption top / middle / bottom. */
  alignItems: 'flex-start' | 'center' | 'flex-end';
  /** Side margin as % of frame width. */
  marginHCqw: number;
  /** Physical caption alignment, mirroring the ASS alignment code. */
  textAlign: 'center' | 'right' | 'left';
  /** Top/bottom margin as % of frame width (converted from % of height). */
  marginVCqw: number;
}

const RATIO_DIMS: Record<MotionRatio, { width: number; height: number }> = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 720, height: 900 },
};

const SIZE_FACTORS: Record<MotionCaptionSize, number> = {
  small: 0.05, medium: 0.07, large: 0.09,
};

// Decoded from the server's ASS colours: &H00FFFFFF, &H0000E6FF,
// &H001A7AFF, &H003A1F0B (alpha, blue, green, red).
const COLORS: Record<MotionCaptionColor, { color: string; outlineColor: string }> = {
  white: { color: '#FFFFFF', outlineColor: '#000000' },
  yellow: { color: '#FFE600', outlineColor: '#000000' },
  orange: { color: '#FF7A1A', outlineColor: '#000000' },
  navy: { color: '#0B1F3A', outlineColor: '#FFFFFF' },
};

const OUTLINE_EMS: Record<MotionCaptionOutline, number> = {
  light: 0.025, normal: 0.05, strong: 0.0875,
};

const SHADOW_EMS: Record<MotionCaptionShadow, number> = {
  none: 0, light: 0.04, strong: 0.0833,
};

// Mirrors the server's ASS box alpha (solid &H00, semi &H80, faint
// &HC0 — alpha is transparency there, so CSS opacity is 1 - alpha/255).
const BOX_OPACITIES: Record<MotionCaptionBoxOpacity, number> = {
  solid: 1, semi: 0.5, faint: 0.25,
};

// Mirrors the server's caption-lift factors on the 9%-of-height margin.
const LIFT_FACTORS: Record<MotionCaptionLift, number> = {
  normal: 1, raised: 1.8, high: 2.8,
};

// Mirrors the server's caption-width side margins (% of frame width).
const WIDTH_MARGINS_CQW: Record<MotionCaptionWidth, number> = {
  normal: 6, narrow: 14, wide: 3,
};

function boxColorWithOpacity(hex: string, opacity: MotionCaptionBoxOpacity): string {
  if (opacity === 'solid') return hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${BOX_OPACITIES[opacity]})`;
}

export function captionPreviewStyle(args: {
  ratio: MotionRatio;
  captionSize: MotionCaptionSize;
  captionPosition: MotionCaptionPosition;
  captionBoxed: boolean;
  captionColor: MotionCaptionColor;
  captionOutline: MotionCaptionOutline;
  captionShadow: MotionCaptionShadow;
  captionBoxOpacity: MotionCaptionBoxOpacity;
  captionLift: MotionCaptionLift;
  captionWidth: MotionCaptionWidth;
  captionAlign: MotionCaptionAlign;
}): CaptionPreviewStyle {
  const { width, height } = RATIO_DIMS[args.ratio];
  const { color, outlineColor } = COLORS[args.captionColor];
  return {
    aspectRatio: `${width} / ${height}`,
    fontSizeCqw: Math.round(SIZE_FACTORS[args.captionSize] * 1000) / 10,
    color,
    outlineColor,
    outlineEm: OUTLINE_EMS[args.captionOutline],
    shadowEm: SHADOW_EMS[args.captionShadow],
    boxColor: args.captionBoxed ? boxColorWithOpacity(outlineColor, args.captionBoxOpacity) : null,
    alignItems: { bottom: 'flex-end', middle: 'center', top: 'flex-start' }[args.captionPosition] as CaptionPreviewStyle['alignItems'],
    marginHCqw: WIDTH_MARGINS_CQW[args.captionWidth],
    textAlign: args.captionAlign,
    // Server marginV is 9% of height (0 when centred); express it in
    // frame-width units so one container unit drives the whole preview.
    marginVCqw: args.captionPosition === 'middle' ? 0
      : (9 * LIFT_FACTORS[args.captionLift] * height) / width,
  };
}

/** Clamp a chosen preview-scene index to the scenes that exist. */
export function resolveCaptionPreviewSceneIndex(index: number, sceneCount: number): number {
  if (!Number.isFinite(index) || sceneCount <= 0) return 0;
  return Math.min(sceneCount - 1, Math.max(0, Math.trunc(index)));
}

/** Step the preview scene by delta, clamped at both ends (no wrap). */
export function stepCaptionPreviewSceneIndex(
  index: number, sceneCount: number, delta: number,
): number {
  if (!Number.isFinite(delta) || sceneCount <= 0) return 0;
  return resolveCaptionPreviewSceneIndex(
    resolveCaptionPreviewSceneIndex(index, sceneCount) + Math.trunc(delta),
    sceneCount);
}

/**
 * Logo placement for the preview frame, mirroring the server overlay
 * (MOTION_LOGO_SIZES/MOTION_LOGO_MARGIN in motion-video.ts): width as
 * % of frame width, 4%-of-width inset from the chosen corner. Vertical
 * inset is expressed in frame-width units (cqw) like the caption margin.
 */
export interface LogoPreviewStyle {
  widthCqw: number;
  insetCqw: number;
  top: boolean;
  /** Physical side — the render is not mirrored by RTL. */
  right: boolean;
}

export function logoPreviewStyle(args: {
  logoPosition: MotionLogoPosition;
  logoSize: MotionLogoSize;
}): LogoPreviewStyle {
  return {
    widthCqw: { small: 12, medium: 18, large: 25 }[args.logoSize],
    insetCqw: 4,
    top: args.logoPosition.startsWith('top'),
    right: args.logoPosition.endsWith('right'),
  };
}

/** First real scene caption for the preview, else the sample text. */
export function pickCaptionPreviewText(
  captions: readonly (string | undefined)[], sample: string,
): string {
  for (const caption of captions) {
    const text = caption?.trim();
    if (text) return text;
  }
  return sample;
}
