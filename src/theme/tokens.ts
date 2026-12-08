/**
 * Design tokens for the Manju Channel Partner app.
 *
 * Colour roles, type families and control sizes are derived from the M Connect Android
 * design system (res/values/colors.xml, themes.xml, values-night/themes.xml, dimens.xml,
 * type.xml, buttons.xml). They are expressed as semantic roles so every screen reads
 * colours by meaning ("surfacePrimary", "foregroundMuted", "success") instead of hex.
 */

export interface SemanticPalette {
  mode: "light" | "dark";
  // Accents
  accentPrimary: string;
  accentPrimaryHover: string;
  accentSecondary: string;
  /** Primary call-to-action fill (M Connect Widget.Mconnect.Button). */
  buttonPrimary: string;
  buttonPrimaryPressed: string;
  /** Foreground drawn on top of accent / primary / status fills. */
  onAccent: string;
  // Surfaces
  windowBg: string;
  surfacePrimary: string;
  surfaceSecondary: string;
  surfaceTertiary: string;
  surfaceInverse: string;
  // Foregrounds
  foregroundPrimary: string;
  foregroundSecondary: string;
  foregroundMuted: string;
  foregroundInverse: string;
  // Borders
  border: string;
  borderLight: string;
  borderStrong: string;
  // Semantic statuses
  error: string;
  success: string;
  warning: string;
  info: string;
  // Soft status tints (chip / banner backgrounds)
  accentLight: string;
  successLight: string;
  warningLight: string;
  errorLight: string;
  infoLight: string;
  // Overlays
  scrim: string;
  // Floating bottom navigation
  navGlassTop: string;
  navGlassBottom: string;
  navBorder: string;
  navActivePill: string;
  navActiveTint: string;
  navInactiveTint: string;
  // Brand header (M Connect bg_attendance_header_gradient: #0B61CA -> #02499D, 24dp lower corners)
  headerGradientStart: string;
  headerGradientEnd: string;
  /** Title and icons on the brand header. */
  onHeader: string;
  /** Subtitle / context line on the brand header (M Connect #E2E8F0). */
  onHeaderMuted: string;
  /** Translucent fill for buttons and chips sitting on the brand header. */
  headerControlBg: string;
  headerControlPressed: string;
}

export const LIGHT_PALETTE: SemanticPalette = {
  mode: "light",
  accentPrimary: "#7C3AED",
  accentPrimaryHover: "#6D28D9",
  accentSecondary: "#A855F7",
  buttonPrimary: "#0B61CA",
  buttonPrimaryPressed: "#02499D",
  onAccent: "#FFFFFF",
  windowBg: "#F4F5F8",
  surfacePrimary: "#FFFFFF",
  surfaceSecondary: "#F4F4F5",
  surfaceTertiary: "#E4E4E7",
  surfaceInverse: "#18181B",
  foregroundPrimary: "#18181B",
  foregroundSecondary: "#52525B",
  foregroundMuted: "#696972",
  foregroundInverse: "#FFFFFF",
  border: "#E4E4E7",
  borderLight: "#F0F0F2",
  borderStrong: "#D4D4D8",
  error: "#DC2626",
  success: "#15803D",
  warning: "#B45309",
  info: "#1D4ED8",
  accentLight: "#EDE9FE",
  successLight: "#DCFCE7",
  warningLight: "#FEF3C7",
  errorLight: "#FEE2E2",
  infoLight: "#DBEAFE",
  scrim: "rgba(9, 9, 11, 0.5)",
  // M Connect GlassNavBar: white glass capsule, 8% green selection thumb (0x141BCA0B).
  // Tints are darkened from #1BCA0B/#D0D5DD so labels pass WCAG AA on white.
  navGlassTop: "rgba(255, 255, 255, 1)",
  navGlassBottom: "rgba(255, 255, 255, 0.93)",
  navBorder: "rgba(16, 24, 40, 0.06)",
  navActivePill: "rgba(27, 202, 11, 0.12)",
  navActiveTint: "#237A0E",
  navInactiveTint: "#667085",
  headerGradientStart: "#0B61CA",
  headerGradientEnd: "#02499D",
  onHeader: "#FFFFFF",
  onHeaderMuted: "#E2E8F0",
  headerControlBg: "rgba(255,255,255,0.16)",
  headerControlPressed: "rgba(255,255,255,0.28)",
};

export const DARK_PALETTE: SemanticPalette = {
  mode: "dark",
  accentPrimary: "#A78BFA",
  accentPrimaryHover: "#8B5CF6",
  accentSecondary: "#7C3AED",
  buttonPrimary: "#2F7BE0",
  buttonPrimaryPressed: "#0B61CA",
  onAccent: "#FFFFFF",
  windowBg: "#0A0A0A",
  surfacePrimary: "#141416",
  surfaceSecondary: "#1C1C1F",
  surfaceTertiary: "#27272A",
  surfaceInverse: "#FAFAFA",
  foregroundPrimary: "#FAFAFA",
  foregroundSecondary: "#B4B4BC",
  foregroundMuted: "#8A8A93",
  foregroundInverse: "#0A0A0A",
  border: "#2A2A2E",
  borderLight: "#1F1F23",
  borderStrong: "#3F3F46",
  error: "#F87171",
  success: "#4ADE80",
  warning: "#FBBF24",
  info: "#60A5FA",
  accentLight: "#2A1A4A",
  successLight: "#0F2A1A",
  warningLight: "#33240A",
  errorLight: "#3A1414",
  infoLight: "#14243F",
  scrim: "rgba(0, 0, 0, 0.62)",
  navGlassTop: "rgba(36, 36, 40, 0.98)",
  navGlassBottom: "rgba(26, 26, 29, 0.97)",
  navBorder: "rgba(255, 255, 255, 0.08)",
  navActivePill: "rgba(91, 224, 75, 0.16)",
  navActiveTint: "#6EE35F",
  navInactiveTint: "#9A9AA3",
  headerGradientStart: "#0A56B4",
  headerGradientEnd: "#013A80",
  onHeader: "#FFFFFF",
  onHeaderMuted: "#E2E8F0",
  headerControlBg: "rgba(255,255,255,0.14)",
  headerControlPressed: "rgba(255,255,255,0.26)",
};

/** 4-pt spacing scale. */
export const SPACE = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const DIMENS = {
  screenPaddingH: 16,
  authPaddingH: 20,
  sectionGap: 16,
  fieldGap: 8,
  inputHeight: 52,
  inputCorner: 12,
  inputPaddingH: 14,
  buttonHeight: 52,
  buttonSmallHeight: 44,
  buttonCorner: 12,
  cardCorner: 16,
  cardPadding: 16,
  otpBoxHeight: 56,
  otpBoxCorner: 12,
  pillRadius: 999,
  /** Floating capsule nav (M Connect GlassNavBar: 66dp tall, 32dp side margins). */
  navBarHeight: 66,
  navBarSideMargin: 32,
  navBarGap: 8,
  /** Legacy constant; tab screens use useTabBarInset() instead. */
  tabBarClearance: 96,
  minTouchTarget: 44,
} as const;

export const FONTS = {
  regular: "Inter-Regular",
  medium: "Inter-Medium",
  semibold: "Inter-SemiBold",
  bold: "Inter-Bold",
  monoRegular: "GeistMono-Regular",
  monoSemibold: "GeistMono-SemiBold",
} as const;

/**
 * Type scale (M Connect type.xml: HeadingLg 28, Body 15, BodySmall 13, Label 14,
 * LabelSmall 12, BrandLabel 12/0.15em, OtpDigit 22 mono, Timer 13 mono).
 */
export const TYPE = {
  display: { fontFamily: FONTS.bold, fontSize: 26, lineHeight: 32 },
  title: { fontFamily: FONTS.bold, fontSize: 20, lineHeight: 26 },
  heading: { fontFamily: FONTS.semibold, fontSize: 16, lineHeight: 22 },
  subheading: { fontFamily: FONTS.semibold, fontSize: 14, lineHeight: 20 },
  body: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 22 },
  bodySmall: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 19 },
  label: { fontFamily: FONTS.medium, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 17 },
  overline: { fontFamily: FONTS.semibold, fontSize: 11, lineHeight: 14, letterSpacing: 1.1 },
  mono: { fontFamily: FONTS.monoRegular, fontSize: 13, lineHeight: 18 },
  monoStrong: { fontFamily: FONTS.monoSemibold, fontSize: 14, lineHeight: 20 },
  metric: { fontFamily: FONTS.monoSemibold, fontSize: 24, lineHeight: 30 },
} as const;

export type TypeVariant = keyof typeof TYPE;
