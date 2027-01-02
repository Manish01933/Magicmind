import type { WebSocket } from 'ws';

export type DualityFontStyle = 'handwriting' | 'marker' | 'serif' | 'chalk' | 'mono';
export type DualityBlendMode = 'normal' | 'multiply' | 'screen';
export type DualityRevealAnimation = 'write' | 'fade' | 'instant';
export type DualityAspectMode = 'portrait' | 'landscape';
export type DualityPlayerSkin = 'gallery' | 'clean';
export type DualityPredictionMode = 'text' | 'drawing' | 'both';
export type DualityVibrationLevel = 'strong' | 'subtle' | 'off';
export type DualityThrowDirection = 'left' | 'right' | 'up' | 'down';
export type DualitySpectatorMode = 'calculator' | 'notes' | 'transmitter';
export type DualityOpenerMode = 'calculator' | 'notes' | 'gallery';
export type DualityCalcTheme = 'auto' | 'ios' | 'android' | 'samsung' | 'xiaomi' | 'oneplus';
export type DualityAfterVanish = 'google_replace' | 'blank';
export type DualityPhase = 'idle' | 'teleported' | 'vanished';

export interface DualityPoint {
  x: number; // normalized 0..1 inside overlay box
  y: number; // normalized 0..1 inside overlay box
}

export interface DualityStroke {
  points: DualityPoint[];
  color?: string;
  width?: number;
}

export interface DualityKeyframe {
  timeSec: number;
  x: number; // 0..1 relative to video frame
  y: number; // 0..1 relative to video frame
  rotationDeg: number;
  scale: number;
  scaleX?: number; // optional horizontal foreshortening during angled entry/exit
}

export interface DualityTeleportPayload {
  eventId: string;
  throwDirection: DualityThrowDirection;
  predictionText: string;
  predictionSubtext: string;
  predictionMode: DualityPredictionMode;
  drawingStrokes: DualityStroke[];
  videoUrl: string;
  useCustomVideo: boolean;
  issuedAt: number;
}

export interface DualityConfig {
  revealStartSec: number;
  revealEndSec: number;
  overlayX: number; // 0..1 center X relative to video frame
  overlayY: number; // 0..1 center Y relative to video frame
  overlayWidth: number; // 0.15..0.95 fraction of video width
  overlayRotationDeg: number; // -45..45
  overlaySkewDeg: number; // -25..25
  fontSize: number; // px relative to 720px reference height
  fontStyle: DualityFontStyle;
  inkColor: string;
  blendMode: DualityBlendMode;
  opacity: number; // 0.15..1
  blurPx: number; // 0..3
  revealAnimation: DualityRevealAnimation;
  drawDurationSec: number; // 0.3..4
  aspectMode: DualityAspectMode;
  playerSkin: DualityPlayerSkin;
  autoPlayOnStart: boolean;
  loopVideo: boolean;
  useCustomVideo: boolean;
  customVideoUrl: string;
  customVideoName: string;
  videoDurationSec: number;
  secondaryTextEnabled: boolean;
  headerLabel: string;
  transmitterVibration: DualityVibrationLevel;
  spectatorMode: DualitySpectatorMode;
  calculatorTheme: DualityCalcTheme;
  afterVanishAction: DualityAfterVanish;
  shatterAfterVideoEndSec: number;
  showFakeGallery: boolean;
  galleryFolderName: string;
  startOnCalculator: boolean;
  openerMode: DualityOpenerMode;
  mirrorCalcToSpectator: boolean;
  hiddenPresetIds: string[];
  keyframes: DualityKeyframe[];
}

export interface DualityPlaybackCommand {
  action: 'play' | 'pause' | 'restart' | 'seek' | 'reveal_now';
  seq: number;
  timeSec?: number;
  issuedAt: number;
}

export interface DualityHistoryItem {
  id: string;
  text: string;
  subtext: string;
  mode: DualityPredictionMode;
  strokeCount: number;
  sentAt: number;
}

export interface DualityPublicState {
  config: DualityConfig;
  predictionText: string;
  predictionSubtext: string;
  predictionMode: DualityPredictionMode;
  drawingStrokes: DualityStroke[];
  predictionUpdatedAt: number;
  predictionSeq: number;
  predictionOriginId: string;
  playbackCommand: DualityPlaybackCommand | null;
  phase: DualityPhase;
  lastTeleport: DualityTeleportPayload | null;
  shatterRequestedAt: number | null;
  routineLocked: boolean;
  playerCount: number;
  transmitterCount: number;
  history: DualityHistoryItem[];
}

export const DUALITY_GARDEN_VIDEO_URL = '/assets/aistudio/gemini_generated_video__5__6a7f55a1.mp4';
export const DUALITY_MARKER_VIDEO_URL = '/assets/aistudio/gemini_generated_video__4__555c3454.mp4';
export const DUALITY_STUDIO_VIDEO_URL = '/assets/aistudio/gemini_generated_video__3__637b9062.mp4';
export const DUALITY_NOTEBOOK_VIDEO_URL = '/assets/aistudio/gemini_generated_video__6__e7f37c5e.mp4';
export const DUALITY_GARDEN_TRIPOD_VIDEO_URL = '/assets/aistudio/gemini_generated_video__9__fcf8bad1.mp4';
export const DUALITY_VELVET_REVEAL_VIDEO_URL = '/assets/aistudio/gemini_generated_video__10__77633177.mp4';

export type DualityPresetId =
  | 'garden_marker'
  | 'studio_marker'
  | 'studio_board'
  | 'notebook_punjabi'
  | 'garden_tripod'
  | 'velvet_reveal'
  | 'shelf_static'
  | 'hand_held';
export const VALID_DUALITY_PRESET_IDS: DualityPresetId[] = [
  'garden_marker',
  'studio_marker',
  'studio_board',
  'notebook_punjabi',
  'garden_tripod',
  'velvet_reveal',
  'shelf_static',
  'hand_held',
];

export const DUALITY_GARDEN_CONFIG: DualityConfig = {
  revealStartSec: 0,
  revealEndSec: 10.03,
  overlayX: 0.3438,
  overlayY: 0.4039,
  overlayWidth: 0.36,
  overlayRotationDeg: 0,
  overlaySkewDeg: 0,
  fontSize: 128,
  fontStyle: 'handwriting',
  inkColor: '#162547',
  blendMode: 'multiply',
  opacity: 0.9,
  blurPx: 0.35,
  revealAnimation: 'instant',
  drawDurationSec: 0.9,
  aspectMode: 'portrait',
  playerSkin: 'gallery',
  autoPlayOnStart: false,
  loopVideo: false,
  useCustomVideo: true,
  customVideoUrl: DUALITY_GARDEN_VIDEO_URL,
  customVideoName: 'Garden',
  videoDurationSec: 10.03,
  secondaryTextEnabled: false,
  headerLabel: 'THIS IS YOUR NUMBER',
  transmitterVibration: 'strong',
  spectatorMode: 'calculator',
  calculatorTheme: 'auto',
  afterVanishAction: 'google_replace',
  shatterAfterVideoEndSec: 0.7,
  showFakeGallery: true,
  galleryFolderName: 'Prediction Box',
  startOnCalculator: true,
  openerMode: 'calculator',
  mirrorCalcToSpectator: true,
  hiddenPresetIds: [],
  keyframes: [],
};

export const DUALITY_MARKER_CONFIG: DualityConfig = {
  revealStartSec: 0,
  revealEndSec: 10.03,
  overlayX: 0.321,
  overlayY: 0.4048,
  overlayWidth: 0.35,
  overlayRotationDeg: 0,
  overlaySkewDeg: 0,
  fontSize: 128,
  fontStyle: 'handwriting',
  inkColor: '#162547',
  blendMode: 'multiply',
  opacity: 0.9,
  blurPx: 0.35,
  revealAnimation: 'instant',
  drawDurationSec: 0.9,
  aspectMode: 'portrait',
  playerSkin: 'gallery',
  autoPlayOnStart: false,
  loopVideo: false,
  useCustomVideo: true,
  customVideoUrl: DUALITY_MARKER_VIDEO_URL,
  customVideoName: 'Studio Marker (Locked)',
  videoDurationSec: 10.03,
  secondaryTextEnabled: false,
  headerLabel: 'THIS IS YOUR NUMBER',
  transmitterVibration: 'strong',
  spectatorMode: 'calculator',
  calculatorTheme: 'auto',
  afterVanishAction: 'google_replace',
  shatterAfterVideoEndSec: 0.7,
  showFakeGallery: true,
  galleryFolderName: 'Prediction Box',
  startOnCalculator: true,
  openerMode: 'calculator',
  mirrorCalcToSpectator: true,
  hiddenPresetIds: [],
  keyframes: [],
};

export const DUALITY_STUDIO_CONFIG: DualityConfig = {
  revealStartSec: 0,
  revealEndSec: 10.03,
  overlayX: 0.3154,
  overlayY: 0.4059,
  overlayWidth: 0.34,
  overlayRotationDeg: 0,
  overlaySkewDeg: 0,
  fontSize: 122,
  fontStyle: 'handwriting',
  inkColor: '#162547',
  blendMode: 'multiply',
  opacity: 0.9,
  blurPx: 0.35,
  revealAnimation: 'instant',
  drawDurationSec: 0.9,
  aspectMode: 'portrait',
  playerSkin: 'gallery',
  autoPlayOnStart: false,
  loopVideo: false,
  useCustomVideo: true,
  customVideoUrl: DUALITY_STUDIO_VIDEO_URL,
  customVideoName: 'Studio Easel Board (Locked)',
  videoDurationSec: 10.03,
  secondaryTextEnabled: false,
  headerLabel: 'THIS IS YOUR NUMBER',
  transmitterVibration: 'strong',
  spectatorMode: 'calculator',
  calculatorTheme: 'auto',
  afterVanishAction: 'google_replace',
  shatterAfterVideoEndSec: 0.7,
  showFakeGallery: true,
  galleryFolderName: 'Prediction Box',
  startOnCalculator: true,
  openerMode: 'calculator',
  mirrorCalcToSpectator: true,
  hiddenPresetIds: [],
  keyframes: [],
};

export const DUALITY_NOTEBOOK_CONFIG: DualityConfig = {
  revealStartSec: 0,
  revealEndSec: 10.03,
  overlayX: 0.855,
  overlayY: 0.775,
  overlayWidth: 0.23,
  overlayRotationDeg: -4.2,
  overlaySkewDeg: 0,
  fontSize: 92,
  fontStyle: 'handwriting',
  inkColor: '#162547',
  blendMode: 'multiply',
  opacity: 0.88,
  blurPx: 0.3,
  revealAnimation: 'instant',
  drawDurationSec: 0.9,
  aspectMode: 'portrait',
  playerSkin: 'gallery',
  autoPlayOnStart: false,
  loopVideo: false,
  useCustomVideo: true,
  customVideoUrl: DUALITY_NOTEBOOK_VIDEO_URL,
  customVideoName: 'Notebook (Punjabi)',
  videoDurationSec: 10.03,
  secondaryTextEnabled: false,
  headerLabel: 'THIS IS YOUR NUMBER',
  transmitterVibration: 'strong',
  spectatorMode: 'calculator',
  calculatorTheme: 'auto',
  afterVanishAction: 'google_replace',
  shatterAfterVideoEndSec: 0.7,
  showFakeGallery: true,
  galleryFolderName: 'Prediction Box',
  startOnCalculator: true,
  openerMode: 'calculator',
  mirrorCalcToSpectator: true,
  hiddenPresetIds: [],
  keyframes: [
    { timeSec: 0.0, x: 0.814, y: 0.659, rotationDeg: -5.5, scale: 0.88, scaleX: 1 },
    { timeSec: 1.0, x: 0.831, y: 0.68, rotationDeg: -5.2, scale: 0.93, scaleX: 1 },
    { timeSec: 2.0, x: 0.853, y: 0.705, rotationDeg: -4.8, scale: 0.98, scaleX: 1 },
    { timeSec: 3.0, x: 0.861, y: 0.741, rotationDeg: -4.5, scale: 1.02, scaleX: 1 },
    { timeSec: 4.0, x: 0.858, y: 0.773, rotationDeg: -4.2, scale: 1.04, scaleX: 1 },
    { timeSec: 5.0, x: 0.864, y: 0.791, rotationDeg: -4.0, scale: 1.05, scaleX: 1 },
    { timeSec: 6.0, x: 0.864, y: 0.795, rotationDeg: -4.0, scale: 1.05, scaleX: 1 },
    { timeSec: 7.0, x: 0.864, y: 0.791, rotationDeg: -4.0, scale: 1.05, scaleX: 1 },
    { timeSec: 8.0, x: 0.858, y: 0.785, rotationDeg: -4.1, scale: 1.04, scaleX: 1 },
    { timeSec: 9.0, x: 0.85, y: 0.772, rotationDeg: -4.2, scale: 1.03, scaleX: 1 },
    { timeSec: 10.03, x: 0.85, y: 0.758, rotationDeg: -4.2, scale: 1.02, scaleX: 1 },
  ],
};

export const DUALITY_GARDEN_TRIPOD_CONFIG: DualityConfig = {
  revealStartSec: 0,
  revealEndSec: 10.03,
  overlayX: 0.78,
  overlayY: 0.408,
  overlayWidth: 0.32,
  overlayRotationDeg: 0.8,
  overlaySkewDeg: 0,
  fontSize: 112,
  fontStyle: 'marker',
  inkColor: '#162547',
  blendMode: 'multiply',
  opacity: 0.9,
  blurPx: 0.35,
  revealAnimation: 'instant',
  drawDurationSec: 0.9,
  aspectMode: 'portrait',
  playerSkin: 'gallery',
  autoPlayOnStart: false,
  loopVideo: false,
  useCustomVideo: true,
  customVideoUrl: DUALITY_GARDEN_TRIPOD_VIDEO_URL,
  customVideoName: 'Garden Tripod (Hindi)',
  videoDurationSec: 10.03,
  secondaryTextEnabled: false,
  headerLabel: 'THIS IS YOUR NUMBER',
  transmitterVibration: 'strong',
  spectatorMode: 'calculator',
  calculatorTheme: 'auto',
  afterVanishAction: 'google_replace',
  shatterAfterVideoEndSec: 0.7,
  showFakeGallery: true,
  galleryFolderName: 'Prediction Box',
  startOnCalculator: true,
  openerMode: 'calculator',
  mirrorCalcToSpectator: true,
  hiddenPresetIds: [],
  keyframes: [],
};

export const DUALITY_VELVET_REVEAL_CONFIG: DualityConfig = {
  revealStartSec: 3.18,
  revealEndSec: 10.0,
  overlayX: 0.258,
  overlayY: 0.402,
  overlayWidth: 0.36,
  overlayRotationDeg: 0.25,
  overlaySkewDeg: 0,
  fontSize: 118,
  fontStyle: 'handwriting',
  inkColor: '#162547',
  blendMode: 'multiply',
  opacity: 0.9,
  blurPx: 0.35,
  revealAnimation: 'instant',
  drawDurationSec: 0.9,
  aspectMode: 'portrait',
  playerSkin: 'gallery',
  autoPlayOnStart: false,
  loopVideo: false,
  useCustomVideo: true,
  customVideoUrl: DUALITY_VELVET_REVEAL_VIDEO_URL,
  customVideoName: 'Velvet Reveal (Night)',
  videoDurationSec: 10.0,
  secondaryTextEnabled: false,
  headerLabel: '',
  transmitterVibration: 'strong',
  spectatorMode: 'calculator',
  calculatorTheme: 'auto',
  afterVanishAction: 'google_replace',
  shatterAfterVideoEndSec: 0.7,
  showFakeGallery: true,
  galleryFolderName: 'Prediction Box',
  startOnCalculator: true,
  openerMode: 'calculator',
  mirrorCalcToSpectator: true,
  hiddenPresetIds: [],
  keyframes: [
    { timeSec: 0.0, x: 0.262, y: 0.402, rotationDeg: 0.25, scale: 1, scaleX: 1 },
    { timeSec: 3.25, x: 0.262, y: 0.402, rotationDeg: 0.25, scale: 1, scaleX: 1 },
    { timeSec: 4.0, x: 0.255, y: 0.404, rotationDeg: 0.25, scale: 1, scaleX: 1 },
    { timeSec: 5.0, x: 0.242, y: 0.406, rotationDeg: 0.25, scale: 1, scaleX: 1 },
    { timeSec: 6.0, x: 0.232, y: 0.406, rotationDeg: 0.35, scale: 1, scaleX: 1 },
    { timeSec: 7.0, x: 0.225, y: 0.406, rotationDeg: 0.4, scale: 1, scaleX: 1 },
    { timeSec: 8.5, x: 0.225, y: 0.406, rotationDeg: 0.35, scale: 1, scaleX: 1 },
    { timeSec: 10.0, x: 0.225, y: 0.405, rotationDeg: 0.35, scale: 1, scaleX: 1 },
  ],
};

export const DUALITY_STATIC_CONFIG: DualityConfig = {
  revealStartSec: 4.03,
  revealEndSec: 7.9,
  overlayX: 0.54,
  overlayY: 0.459,
  overlayWidth: 0.172,
  overlayRotationDeg: 0.3,
  overlaySkewDeg: 0,
  fontSize: 74,
  fontStyle: 'handwriting',
  inkColor: '#1b2b52',
  blendMode: 'multiply',
  opacity: 0.82,
  blurPx: 0.5,
  revealAnimation: 'instant',
  drawDurationSec: 0.9,
  aspectMode: 'portrait',
  playerSkin: 'gallery',
  autoPlayOnStart: false,
  loopVideo: false,
  useCustomVideo: true,
  customVideoUrl: '/assets/duality_static.mp4',
  customVideoName: 'Shelf Board Reveal (Fixed)',
  videoDurationSec: 7.86,
  secondaryTextEnabled: false,
  headerLabel: 'THIS IS YOUR NUMBER',
  transmitterVibration: 'strong',
  spectatorMode: 'calculator',
  calculatorTheme: 'auto',
  afterVanishAction: 'google_replace',
  shatterAfterVideoEndSec: 0.7,
  showFakeGallery: true,
  galleryFolderName: 'Prediction Box',
  startOnCalculator: true,
  openerMode: 'calculator',
  mirrorCalcToSpectator: true,
  hiddenPresetIds: [],
  keyframes: [
    { timeSec: 4.027, x: 0.414, y: 0.5004, rotationDeg: 0.27, scale: 1, scaleX: 1 },
    { timeSec: 4.06, x: 0.4143, y: 0.5011, rotationDeg: 0.27, scale: 1, scaleX: 1 },
    { timeSec: 4.093, x: 0.4146, y: 0.5017, rotationDeg: 0.27, scale: 1, scaleX: 1 },
    { timeSec: 4.126, x: 0.4147, y: 0.502, rotationDeg: 0.27, scale: 1, scaleX: 1 },
    { timeSec: 4.16, x: 0.4148, y: 0.5021, rotationDeg: 0.27, scale: 1, scaleX: 1 },
    { timeSec: 4.193, x: 0.4149, y: 0.5019, rotationDeg: 0.27, scale: 1, scaleX: 1 },
    { timeSec: 4.226, x: 0.4151, y: 0.5015, rotationDeg: 0.28, scale: 1, scaleX: 1 },
    { timeSec: 4.26, x: 0.4154, y: 0.5011, rotationDeg: 0.28, scale: 1, scaleX: 1 },
    { timeSec: 4.293, x: 0.4159, y: 0.5006, rotationDeg: 0.29, scale: 1, scaleX: 1 },
    { timeSec: 4.326, x: 0.4167, y: 0.5001, rotationDeg: 0.29, scale: 1, scaleX: 1 },
    { timeSec: 4.359, x: 0.4177, y: 0.4995, rotationDeg: 0.31, scale: 1, scaleX: 1 },
    { timeSec: 4.393, x: 0.4187, y: 0.4989, rotationDeg: 0.32, scale: 1, scaleX: 1 },
    { timeSec: 4.426, x: 0.4198, y: 0.4983, rotationDeg: 0.35, scale: 1, scaleX: 1 },
    { timeSec: 4.459, x: 0.4209, y: 0.4977, rotationDeg: 0.37, scale: 1, scaleX: 1 },
    { timeSec: 4.492, x: 0.422, y: 0.4973, rotationDeg: 0.39, scale: 1, scaleX: 1 },
    { timeSec: 4.526, x: 0.4232, y: 0.4969, rotationDeg: 0.42, scale: 1, scaleX: 1 },
    { timeSec: 4.559, x: 0.4247, y: 0.4965, rotationDeg: 0.44, scale: 1, scaleX: 1 },
    { timeSec: 4.592, x: 0.4265, y: 0.4961, rotationDeg: 0.47, scale: 1, scaleX: 1 },
    { timeSec: 4.626, x: 0.4285, y: 0.4954, rotationDeg: 0.49, scale: 1, scaleX: 1 },
    { timeSec: 4.659, x: 0.431, y: 0.4944, rotationDeg: 0.52, scale: 1, scaleX: 1 },
    { timeSec: 4.692, x: 0.4336, y: 0.4933, rotationDeg: 0.54, scale: 1, scaleX: 1 },
    { timeSec: 4.725, x: 0.4364, y: 0.4922, rotationDeg: 0.55, scale: 1, scaleX: 1 },
    { timeSec: 4.759, x: 0.4392, y: 0.4912, rotationDeg: 0.57, scale: 1, scaleX: 1 },
    { timeSec: 4.792, x: 0.4419, y: 0.4902, rotationDeg: 0.58, scale: 1, scaleX: 1 },
    { timeSec: 4.825, x: 0.4445, y: 0.4893, rotationDeg: 0.59, scale: 1, scaleX: 1 },
    { timeSec: 4.859, x: 0.4469, y: 0.4884, rotationDeg: 0.6, scale: 1, scaleX: 1 },
    { timeSec: 4.892, x: 0.4492, y: 0.4874, rotationDeg: 0.61, scale: 1, scaleX: 1 },
    { timeSec: 4.925, x: 0.4516, y: 0.4864, rotationDeg: 0.61, scale: 1, scaleX: 1 },
    { timeSec: 4.958, x: 0.4542, y: 0.4855, rotationDeg: 0.61, scale: 1, scaleX: 1 },
    { timeSec: 4.992, x: 0.4569, y: 0.4845, rotationDeg: 0.61, scale: 1, scaleX: 1 },
    { timeSec: 5.025, x: 0.4599, y: 0.4837, rotationDeg: 0.61, scale: 1, scaleX: 1 },
    { timeSec: 5.058, x: 0.4631, y: 0.4828, rotationDeg: 0.61, scale: 1, scaleX: 1 },
    { timeSec: 5.125, x: 0.4664, y: 0.4819, rotationDeg: 0.61, scale: 1, scaleX: 1 },
    { timeSec: 5.158, x: 0.4696, y: 0.4809, rotationDeg: 0.6, scale: 1, scaleX: 1 },
    { timeSec: 5.191, x: 0.4726, y: 0.4799, rotationDeg: 0.59, scale: 1, scaleX: 1 },
    { timeSec: 5.225, x: 0.4753, y: 0.4789, rotationDeg: 0.59, scale: 1, scaleX: 1 },
    { timeSec: 5.258, x: 0.478, y: 0.4778, rotationDeg: 0.58, scale: 1, scaleX: 1 },
    { timeSec: 5.291, x: 0.4807, y: 0.4768, rotationDeg: 0.57, scale: 1, scaleX: 1 },
    { timeSec: 5.324, x: 0.4835, y: 0.4758, rotationDeg: 0.56, scale: 1, scaleX: 1 },
    { timeSec: 5.358, x: 0.4863, y: 0.4748, rotationDeg: 0.55, scale: 1, scaleX: 1 },
    { timeSec: 5.391, x: 0.4892, y: 0.4738, rotationDeg: 0.54, scale: 1, scaleX: 1 },
    { timeSec: 5.424, x: 0.4922, y: 0.4728, rotationDeg: 0.53, scale: 1, scaleX: 1 },
    { timeSec: 5.458, x: 0.4951, y: 0.4718, rotationDeg: 0.53, scale: 1, scaleX: 1 },
    { timeSec: 5.491, x: 0.4981, y: 0.4708, rotationDeg: 0.53, scale: 1, scaleX: 1 },
    { timeSec: 5.524, x: 0.5011, y: 0.4699, rotationDeg: 0.53, scale: 1, scaleX: 1 },
    { timeSec: 5.557, x: 0.5041, y: 0.4689, rotationDeg: 0.53, scale: 1, scaleX: 1 },
    { timeSec: 5.591, x: 0.5071, y: 0.4679, rotationDeg: 0.53, scale: 1, scaleX: 1 },
    { timeSec: 5.624, x: 0.5101, y: 0.467, rotationDeg: 0.53, scale: 1, scaleX: 1 },
    { timeSec: 5.657, x: 0.5131, y: 0.4661, rotationDeg: 0.54, scale: 1, scaleX: 1 },
    { timeSec: 5.691, x: 0.5162, y: 0.4652, rotationDeg: 0.54, scale: 1, scaleX: 1 },
    { timeSec: 5.724, x: 0.5192, y: 0.4643, rotationDeg: 0.55, scale: 1, scaleX: 1 },
    { timeSec: 5.757, x: 0.5223, y: 0.4633, rotationDeg: 0.56, scale: 1, scaleX: 1 },
    { timeSec: 5.79, x: 0.5253, y: 0.4624, rotationDeg: 0.56, scale: 1, scaleX: 1 },
    { timeSec: 5.824, x: 0.5284, y: 0.4614, rotationDeg: 0.57, scale: 1, scaleX: 1 },
    { timeSec: 5.857, x: 0.5315, y: 0.4606, rotationDeg: 0.57, scale: 1, scaleX: 1 },
    { timeSec: 5.89, x: 0.5345, y: 0.4599, rotationDeg: 0.56, scale: 1, scaleX: 1 },
    { timeSec: 5.923, x: 0.5374, y: 0.4593, rotationDeg: 0.55, scale: 1, scaleX: 1 },
    { timeSec: 5.957, x: 0.54, y: 0.4589, rotationDeg: 0.53, scale: 1, scaleX: 1 },
    { timeSec: 5.99, x: 0.5424, y: 0.4587, rotationDeg: 0.51, scale: 1, scaleX: 1 },
    { timeSec: 6.023, x: 0.5445, y: 0.4586, rotationDeg: 0.49, scale: 1, scaleX: 1 },
    { timeSec: 6.057, x: 0.5464, y: 0.4585, rotationDeg: 0.46, scale: 1, scaleX: 1 },
    { timeSec: 6.09, x: 0.548, y: 0.4586, rotationDeg: 0.43, scale: 1, scaleX: 1 },
    { timeSec: 6.123, x: 0.5492, y: 0.4587, rotationDeg: 0.4, scale: 1, scaleX: 1 },
    { timeSec: 6.156, x: 0.55, y: 0.4588, rotationDeg: 0.37, scale: 1, scaleX: 1 },
    { timeSec: 6.19, x: 0.5505, y: 0.459, rotationDeg: 0.34, scale: 1, scaleX: 1 },
    { timeSec: 6.223, x: 0.5506, y: 0.4592, rotationDeg: 0.31, scale: 1, scaleX: 1 },
    { timeSec: 6.256, x: 0.5503, y: 0.4594, rotationDeg: 0.29, scale: 1, scaleX: 1 },
    { timeSec: 6.289, x: 0.5499, y: 0.4597, rotationDeg: 0.26, scale: 1, scaleX: 1 },
    { timeSec: 6.323, x: 0.5492, y: 0.46, rotationDeg: 0.24, scale: 1, scaleX: 1 },
    { timeSec: 6.356, x: 0.5485, y: 0.4604, rotationDeg: 0.22, scale: 1, scaleX: 1 },
    { timeSec: 6.389, x: 0.5478, y: 0.4608, rotationDeg: 0.2, scale: 1, scaleX: 1 },
    { timeSec: 6.423, x: 0.5472, y: 0.4611, rotationDeg: 0.17, scale: 1, scaleX: 1 },
    { timeSec: 6.456, x: 0.5467, y: 0.4615, rotationDeg: 0.14, scale: 1, scaleX: 1 },
    { timeSec: 6.489, x: 0.5462, y: 0.4618, rotationDeg: 0.11, scale: 1, scaleX: 1 },
    { timeSec: 6.522, x: 0.5458, y: 0.4621, rotationDeg: 0.07, scale: 1, scaleX: 1 },
    { timeSec: 6.556, x: 0.5454, y: 0.4625, rotationDeg: 0.04, scale: 1, scaleX: 1 },
    { timeSec: 6.589, x: 0.545, y: 0.4628, rotationDeg: 0.01, scale: 1, scaleX: 1 },
    { timeSec: 6.622, x: 0.5444, y: 0.4632, rotationDeg: -0.02, scale: 1, scaleX: 1 },
    { timeSec: 6.656, x: 0.5438, y: 0.4636, rotationDeg: -0.04, scale: 1, scaleX: 1 },
    { timeSec: 6.689, x: 0.5431, y: 0.4639, rotationDeg: -0.05, scale: 1, scaleX: 1 },
    { timeSec: 6.722, x: 0.5424, y: 0.4642, rotationDeg: -0.06, scale: 1, scaleX: 1 },
    { timeSec: 6.755, x: 0.5417, y: 0.4646, rotationDeg: -0.07, scale: 1, scaleX: 1 },
    { timeSec: 6.789, x: 0.5411, y: 0.4649, rotationDeg: -0.07, scale: 1, scaleX: 1 },
    { timeSec: 6.822, x: 0.5406, y: 0.4652, rotationDeg: -0.07, scale: 1, scaleX: 1 },
    { timeSec: 6.855, x: 0.5402, y: 0.4655, rotationDeg: -0.07, scale: 1, scaleX: 1 },
    { timeSec: 6.888, x: 0.5397, y: 0.4658, rotationDeg: -0.06, scale: 1, scaleX: 1 },
    { timeSec: 6.922, x: 0.5393, y: 0.4661, rotationDeg: -0.06, scale: 1, scaleX: 1 },
    { timeSec: 6.955, x: 0.5388, y: 0.4665, rotationDeg: -0.05, scale: 1, scaleX: 1 },
    { timeSec: 6.988, x: 0.5384, y: 0.4668, rotationDeg: -0.05, scale: 1, scaleX: 1 },
    { timeSec: 7.022, x: 0.538, y: 0.4672, rotationDeg: -0.04, scale: 1, scaleX: 1 },
    { timeSec: 7.055, x: 0.5377, y: 0.4675, rotationDeg: -0.03, scale: 1, scaleX: 1 },
    { timeSec: 7.088, x: 0.5373, y: 0.4679, rotationDeg: -0.03, scale: 1, scaleX: 1 },
    { timeSec: 7.121, x: 0.5369, y: 0.4682, rotationDeg: -0.03, scale: 1, scaleX: 1 },
    { timeSec: 7.155, x: 0.5364, y: 0.4685, rotationDeg: -0.02, scale: 1, scaleX: 1 },
    { timeSec: 7.188, x: 0.5359, y: 0.4687, rotationDeg: -0.02, scale: 1, scaleX: 1 },
    { timeSec: 7.221, x: 0.5353, y: 0.469, rotationDeg: -0.01, scale: 1, scaleX: 1 },
    { timeSec: 7.255, x: 0.5348, y: 0.4692, rotationDeg: 0.0, scale: 1, scaleX: 1 },
    { timeSec: 7.288, x: 0.5342, y: 0.4693, rotationDeg: 0.02, scale: 1, scaleX: 1 },
    { timeSec: 7.321, x: 0.5336, y: 0.4694, rotationDeg: 0.03, scale: 1, scaleX: 1 },
    { timeSec: 7.354, x: 0.5329, y: 0.4694, rotationDeg: 0.04, scale: 1, scaleX: 1 },
    { timeSec: 7.388, x: 0.5323, y: 0.4695, rotationDeg: 0.05, scale: 1, scaleX: 1 },
    { timeSec: 7.421, x: 0.5317, y: 0.4695, rotationDeg: 0.06, scale: 1, scaleX: 1 },
    { timeSec: 7.454, x: 0.531, y: 0.4695, rotationDeg: 0.07, scale: 1, scaleX: 1 },
    { timeSec: 7.487, x: 0.5304, y: 0.4695, rotationDeg: 0.07, scale: 1, scaleX: 1 },
    { timeSec: 7.521, x: 0.5298, y: 0.4696, rotationDeg: 0.08, scale: 1, scaleX: 1 },
    { timeSec: 7.554, x: 0.5292, y: 0.4696, rotationDeg: 0.08, scale: 1, scaleX: 1 },
    { timeSec: 7.587, x: 0.5286, y: 0.4696, rotationDeg: 0.09, scale: 1, scaleX: 1 },
    { timeSec: 7.621, x: 0.5281, y: 0.4696, rotationDeg: 0.1, scale: 1, scaleX: 1 },
    { timeSec: 7.654, x: 0.5277, y: 0.4697, rotationDeg: 0.11, scale: 1, scaleX: 1 },
    { timeSec: 7.687, x: 0.5273, y: 0.4697, rotationDeg: 0.12, scale: 1, scaleX: 1 },
    { timeSec: 7.72, x: 0.5269, y: 0.4697, rotationDeg: 0.14, scale: 1, scaleX: 1 },
    { timeSec: 7.754, x: 0.5265, y: 0.4697, rotationDeg: 0.16, scale: 1, scaleX: 1 },
    { timeSec: 7.787, x: 0.5261, y: 0.4697, rotationDeg: 0.17, scale: 1, scaleX: 1 },
    { timeSec: 7.82, x: 0.5257, y: 0.4697, rotationDeg: 0.19, scale: 1, scaleX: 1 },
    { timeSec: 7.9, x: 0.5257, y: 0.4697, rotationDeg: 0.19, scale: 1, scaleX: 1 },
  ],
};

export const DUALITY_BOARD_CONFIG: DualityConfig = {
  revealStartSec: 2.5,
  revealEndSec: 7.56,
  overlayX: 0.635,
  overlayY: 0.382,
  overlayWidth: 0.285,
  overlayRotationDeg: -1.5,
  overlaySkewDeg: 0,
  fontSize: 78,
  fontStyle: 'marker',
  inkColor: '#142a5c',
  blendMode: 'multiply',
  opacity: 0.88,
  blurPx: 0.45,
  revealAnimation: 'instant',
  drawDurationSec: 0.9,
  aspectMode: 'portrait',
  playerSkin: 'gallery',
  autoPlayOnStart: false,
  loopVideo: false,
  useCustomVideo: true,
  customVideoUrl: '/assets/duality_board.mp4',
  customVideoName: 'White Board Reveal (Blue Pen)',
  videoDurationSec: 7.92,
  secondaryTextEnabled: false,
  headerLabel: 'THIS IS YOUR NUMBER',
  transmitterVibration: 'strong',
  spectatorMode: 'calculator',
  calculatorTheme: 'auto',
  afterVanishAction: 'google_replace',
  shatterAfterVideoEndSec: 0.7,
  showFakeGallery: true,
  galleryFolderName: 'Prediction Box',
  startOnCalculator: true,
  openerMode: 'calculator',
  mirrorCalcToSpectator: true,
  hiddenPresetIds: [],
  keyframes: [
    { timeSec: 2.5, x: 0.905, y: 0.4852, rotationDeg: -25.85, scale: 0.716, scaleX: 0.68 },
    { timeSec: 2.567, x: 0.905, y: 0.4922, rotationDeg: -30.84, scale: 0.78, scaleX: 0.68 },
    { timeSec: 2.633, x: 0.905, y: 0.4894, rotationDeg: -37.61, scale: 0.78, scaleX: 0.68 },
    { timeSec: 2.7, x: 0.905, y: 0.4865, rotationDeg: -42.03, scale: 0.78, scaleX: 0.68 },
    { timeSec: 2.767, x: 0.905, y: 0.4819, rotationDeg: -43.51, scale: 0.78, scaleX: 0.68 },
    { timeSec: 2.833, x: 0.905, y: 0.4785, rotationDeg: -41.98, scale: 0.78, scaleX: 0.68 },
    { timeSec: 2.9, x: 0.8868, y: 0.4706, rotationDeg: -38.92, scale: 0.78, scaleX: 0.68 },
    { timeSec: 2.967, x: 0.8463, y: 0.4573, rotationDeg: -34.65, scale: 0.82, scaleX: 0.879 },
    { timeSec: 3.033, x: 0.8142, y: 0.442, rotationDeg: -30.2, scale: 0.83, scaleX: 0.923 },
    { timeSec: 3.1, x: 0.7814, y: 0.4294, rotationDeg: -26.13, scale: 0.842, scaleX: 0.956 },
    { timeSec: 3.167, x: 0.7484, y: 0.4213, rotationDeg: -22.37, scale: 0.85, scaleX: 0.986 },
    { timeSec: 3.233, x: 0.7154, y: 0.4163, rotationDeg: -19.23, scale: 0.855, scaleX: 1 },
    { timeSec: 3.3, x: 0.6838, y: 0.4126, rotationDeg: -16.84, scale: 0.86, scaleX: 1 },
    { timeSec: 3.367, x: 0.655, y: 0.4101, rotationDeg: -15.06, scale: 0.866, scaleX: 1 },
    { timeSec: 3.433, x: 0.6307, y: 0.4097, rotationDeg: -13.82, scale: 0.875, scaleX: 1 },
    { timeSec: 3.5, x: 0.6111, y: 0.4111, rotationDeg: -12.87, scale: 0.874, scaleX: 1 },
    { timeSec: 3.567, x: 0.5949, y: 0.4145, rotationDeg: -11.5, scale: 0.867, scaleX: 1 },
    { timeSec: 3.633, x: 0.5815, y: 0.4196, rotationDeg: -8.45, scale: 0.857, scaleX: 1 },
    { timeSec: 3.7, x: 0.5708, y: 0.4252, rotationDeg: -2.46, scale: 0.861, scaleX: 1 },
    { timeSec: 3.767, x: 0.5666, y: 0.4274, rotationDeg: -0.11, scale: 0.882, scaleX: 1 },
    { timeSec: 3.833, x: 0.5708, y: 0.4215, rotationDeg: 0.4, scale: 0.924, scaleX: 1 },
    { timeSec: 3.9, x: 0.5825, y: 0.4065, rotationDeg: 0.01, scale: 0.966, scaleX: 1 },
    { timeSec: 3.967, x: 0.5972, y: 0.3853, rotationDeg: -0.4, scale: 0.998, scaleX: 1 },
    { timeSec: 4.033, x: 0.6113, y: 0.3645, rotationDeg: 0.2, scale: 1.038, scaleX: 1 },
    { timeSec: 4.1, x: 0.6232, y: 0.3489, rotationDeg: 0.89, scale: 1.031, scaleX: 1 },
    { timeSec: 4.167, x: 0.6307, y: 0.3408, rotationDeg: 1.24, scale: 1.024, scaleX: 1 },
    { timeSec: 4.233, x: 0.6338, y: 0.3398, rotationDeg: 0.77, scale: 1.017, scaleX: 1 },
    { timeSec: 4.3, x: 0.6327, y: 0.3451, rotationDeg: -0.02, scale: 1.009, scaleX: 1 },
    { timeSec: 4.5, x: 0.6255, y: 0.3718, rotationDeg: -1.47, scale: 1.02, scaleX: 1 },
    { timeSec: 4.7, x: 0.6235, y: 0.3775, rotationDeg: -0.83, scale: 1.005, scaleX: 1 },
    { timeSec: 4.9, x: 0.6287, y: 0.3793, rotationDeg: -0.49, scale: 0.995, scaleX: 1 },
    { timeSec: 5.1, x: 0.6351, y: 0.3806, rotationDeg: -0.74, scale: 0.998, scaleX: 1 },
    { timeSec: 5.3, x: 0.636, y: 0.3812, rotationDeg: -1.59, scale: 0.999, scaleX: 1 },
    { timeSec: 5.5, x: 0.6372, y: 0.381, rotationDeg: -1.55, scale: 0.999, scaleX: 1 },
    { timeSec: 5.7, x: 0.6376, y: 0.3825, rotationDeg: -1.58, scale: 0.999, scaleX: 1 },
    { timeSec: 5.9, x: 0.6362, y: 0.385, rotationDeg: -1.78, scale: 0.999, scaleX: 1 },
    { timeSec: 6.1, x: 0.6335, y: 0.3885, rotationDeg: -1.7, scale: 1.004, scaleX: 1 },
    { timeSec: 6.3, x: 0.6297, y: 0.3895, rotationDeg: -1.52, scale: 0.998, scaleX: 1 },
    { timeSec: 6.5, x: 0.6236, y: 0.3946, rotationDeg: -0.58, scale: 0.988, scaleX: 1 },
    { timeSec: 6.567, x: 0.6255, y: 0.3971, rotationDeg: -0.49, scale: 0.988, scaleX: 1 },
    { timeSec: 6.633, x: 0.6298, y: 0.4016, rotationDeg: -0.27, scale: 0.973, scaleX: 1 },
    { timeSec: 6.7, x: 0.6371, y: 0.4071, rotationDeg: 0.16, scale: 0.966, scaleX: 1 },
    { timeSec: 6.767, x: 0.6462, y: 0.4122, rotationDeg: 0.78, scale: 0.955, scaleX: 1 },
    { timeSec: 6.833, x: 0.6558, y: 0.4159, rotationDeg: 1.17, scale: 0.95, scaleX: 1 },
    { timeSec: 6.9, x: 0.6655, y: 0.4184, rotationDeg: 1.28, scale: 0.948, scaleX: 1 },
    { timeSec: 6.967, x: 0.6761, y: 0.4201, rotationDeg: 1.02, scale: 0.951, scaleX: 1 },
    { timeSec: 7.033, x: 0.6887, y: 0.4217, rotationDeg: 0.51, scale: 0.956, scaleX: 1 },
    { timeSec: 7.1, x: 0.7042, y: 0.4239, rotationDeg: -0.21, scale: 0.959, scaleX: 1 },
    { timeSec: 7.167, x: 0.7227, y: 0.4271, rotationDeg: -0.73, scale: 0.962, scaleX: 1 },
    { timeSec: 7.233, x: 0.7441, y: 0.4314, rotationDeg: -1.8, scale: 0.968, scaleX: 1 },
    { timeSec: 7.3, x: 0.7689, y: 0.4367, rotationDeg: -1.54, scale: 0.977, scaleX: 1 },
    { timeSec: 7.367, x: 0.7982, y: 0.4431, rotationDeg: -0.92, scale: 0.982, scaleX: 0.981 },
    { timeSec: 7.433, x: 0.8459, y: 0.4508, rotationDeg: -0.71, scale: 0.98, scaleX: 0.92 },
    { timeSec: 7.5, x: 0.8906, y: 0.4571, rotationDeg: -0.82, scale: 0.974, scaleX: 0.92 },
    { timeSec: 7.567, x: 0.9322, y: 0.4622, rotationDeg: -1.34, scale: 0.968, scaleX: 0.92 },
  ],
};

export interface DualityVideoPresetItem {
  id: DualityPresetId;
  label: string;
  config: DualityConfig;
}

export const DUALITY_VIDEO_PRESETS: DualityVideoPresetItem[] = [
  { id: 'garden_marker', label: 'Garden', config: DUALITY_GARDEN_CONFIG },
  { id: 'studio_marker', label: 'Studio Marker', config: DUALITY_MARKER_CONFIG },
  { id: 'studio_board', label: 'Studio Board', config: DUALITY_STUDIO_CONFIG },
  { id: 'notebook_punjabi', label: 'Notebook (PA)', config: DUALITY_NOTEBOOK_CONFIG },
  { id: 'garden_tripod', label: 'Garden Tripod', config: DUALITY_GARDEN_TRIPOD_CONFIG },
  { id: 'velvet_reveal', label: 'Velvet Reveal', config: DUALITY_VELVET_REVEAL_CONFIG },
  { id: 'shelf_static', label: 'Shelf Video', config: DUALITY_STATIC_CONFIG },
  { id: 'hand_held', label: 'Hand-Held', config: DUALITY_BOARD_CONFIG },
];

export const DEFAULT_DUALITY_CONFIG: DualityConfig = DUALITY_GARDEN_CONFIG;

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function sanitizeColor(raw: unknown, fallback: string): string {
  const s = String(raw || '').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
  return fallback;
}

function sanitizeStrokes(raw: unknown): DualityStroke[] {
  if (!Array.isArray(raw)) return [];
  const strokes: DualityStroke[] = [];
  for (const item of raw.slice(0, 64)) {
    if (!item || typeof item !== 'object') continue;
    const ptsRaw = (item as { points?: unknown }).points;
    if (!Array.isArray(ptsRaw)) continue;
    const points: DualityPoint[] = [];
    for (const p of ptsRaw.slice(0, 500)) {
      if (!p || typeof p !== 'object') continue;
      const x = clamp(Number((p as { x?: unknown }).x), 0, 1);
      const y = clamp(Number((p as { y?: unknown }).y), 0, 1);
      points.push({ x, y });
    }
    if (points.length === 0) continue;
    const color =
      typeof (item as { color?: unknown }).color === 'string'
        ? sanitizeColor((item as { color?: string }).color, '#1b2640')
        : undefined;
    const width =
      typeof (item as { width?: unknown }).width === 'number'
        ? clamp((item as { width: number }).width, 1, 20)
        : undefined;
    strokes.push({ points, color, width });
  }
  return strokes;
}

function sanitizeKeyframes(raw: unknown, maxDuration: number): DualityKeyframe[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((k): k is Record<string, unknown> => Boolean(k && typeof k === 'object'))
    .slice(0, 240)
    .map((k) => ({
      timeSec: clamp(Number(k.timeSec), 0, Math.max(1, maxDuration)),
      x: clamp(Number(k.x), 0, 1),
      y: clamp(Number(k.y), 0, 1),
      rotationDeg: clamp(Number(k.rotationDeg), -45, 45),
      scale: clamp(Number(k.scale || 1), 0.3, 2.5),
      scaleX:
        typeof k.scaleX === 'number' && Number.isFinite(k.scaleX)
          ? clamp(k.scaleX, 0.25, 1.5)
          : 1,
    }))
    .sort((a, b) => a.timeSec - b.timeSec);
}

/**
 * Pure interpolation helper shared between the Video Player and Settings Calibration Preview
 * so keyframes move the prediction box smoothly along a moving paper/card/slate.
 */
export function resolveOverlayTransform(
  config: DualityConfig,
  timeSec: number
): { x: number; y: number; rotationDeg: number; scale: number; scaleX: number } {
  const kf = config.keyframes;
  if (!kf || kf.length === 0) {
    return {
      x: config.overlayX,
      y: config.overlayY,
      rotationDeg: config.overlayRotationDeg,
      scale: 1,
      scaleX: 1,
    };
  }
  if (timeSec <= kf[0].timeSec) {
    return {
      x: kf[0].x,
      y: kf[0].y,
      rotationDeg: kf[0].rotationDeg,
      scale: kf[0].scale,
      scaleX: kf[0].scaleX ?? 1,
    };
  }
  const last = kf[kf.length - 1];
  if (timeSec >= last.timeSec) {
    return {
      x: last.x,
      y: last.y,
      rotationDeg: last.rotationDeg,
      scale: last.scale,
      scaleX: last.scaleX ?? 1,
    };
  }
  for (let i = 0; i < kf.length - 1; i++) {
    const a = kf[i];
    const b = kf[i + 1];
    if (timeSec >= a.timeSec && timeSec <= b.timeSec) {
      const span = Math.max(0.0001, b.timeSec - a.timeSec);
      const t = (timeSec - a.timeSec) / span;
      const ax = a.scaleX ?? 1;
      const bx = b.scaleX ?? 1;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        rotationDeg: a.rotationDeg + (b.rotationDeg - a.rotationDeg) * t,
        scale: a.scale + (b.scale - a.scale) * t,
        scaleX: ax + (bx - ax) * t,
      };
    }
  }
  return {
    x: config.overlayX,
    y: config.overlayY,
    rotationDeg: config.overlayRotationDeg,
    scale: 1,
    scaleX: 1,
  };
}

export class DualityHub {
  private config: DualityConfig = {
    ...DEFAULT_DUALITY_CONFIG,
    keyframes: DEFAULT_DUALITY_CONFIG.keyframes.map((k) => ({ ...k })),
  };
  private predictionText = '742';
  private predictionSubtext = '';
  private predictionMode: DualityPredictionMode = 'text';
  private drawingStrokes: DualityStroke[] = [];
  private predictionUpdatedAt = Date.now();
  private predictionSeq = 1;
  private predictionOriginId = '';
  private playbackCommand: DualityPlaybackCommand | null = null;
  private playbackSeq = 0;
  private phase: DualityPhase = 'idle';
  private lastTeleport: DualityTeleportPayload | null = null;
  private shatterRequestedAt: number | null = null;
  private routineLocked = true;
  private history: DualityHistoryItem[] = [];

  private playerSockets = new Set<WebSocket>();
  private txSockets = new Set<WebSocket>();

  registerPlayer(ws: WebSocket): void {
    this.playerSockets.add(ws);
    this.sendJson(ws, { type: 'duality:state', state: this.getPublicState() });
    this.broadcastCounts();
  }

  registerTransmitter(ws: WebSocket): void {
    this.txSockets.add(ws);
    this.sendJson(ws, { type: 'duality:state', state: this.getPublicState() });
    this.broadcastCounts();
  }

  unregister(ws: WebSocket): void {
    const removed = this.playerSockets.delete(ws) || this.txSockets.delete(ws);
    if (removed) {
      this.broadcastCounts();
    }
  }

  getPublicState(): DualityPublicState {
    return {
      config: { ...this.config, keyframes: [...this.config.keyframes] },
      predictionText: this.predictionText,
      predictionSubtext: this.predictionSubtext,
      predictionMode: this.predictionMode,
      drawingStrokes: this.drawingStrokes,
      predictionUpdatedAt: this.predictionUpdatedAt,
      predictionSeq: this.predictionSeq,
      predictionOriginId: this.predictionOriginId,
      playbackCommand: this.playbackCommand ? { ...this.playbackCommand } : null,
      phase: this.phase,
      lastTeleport: this.lastTeleport ? { ...this.lastTeleport } : null,
      shatterRequestedAt: this.shatterRequestedAt,
      routineLocked: this.routineLocked,
      playerCount: this.playerSockets.size,
      transmitterCount: this.txSockets.size,
      history: this.history.slice(0, 12),
    };
  }

  updateConfig(patch: Partial<DualityConfig>): DualityPublicState {
    const validFonts: DualityFontStyle[] = ['handwriting', 'marker', 'serif', 'chalk', 'mono'];
    const validBlends: DualityBlendMode[] = ['normal', 'multiply', 'screen'];
    const validAnims: DualityRevealAnimation[] = ['write', 'fade', 'instant'];
    const validAspects: DualityAspectMode[] = ['portrait', 'landscape'];
    const validSkins: DualityPlayerSkin[] = ['gallery', 'clean'];
    const validVibs: DualityVibrationLevel[] = ['strong', 'subtle', 'off'];
    const validSpecModes: DualitySpectatorMode[] = ['calculator', 'notes', 'transmitter'];
    const validOpenerModes: DualityOpenerMode[] = ['calculator', 'notes', 'gallery'];
    const validCalcThemes: DualityCalcTheme[] = [
      'auto',
      'ios',
      'android',
      'samsung',
      'xiaomi',
      'oneplus',
    ];
    const validAfterVanish: DualityAfterVanish[] = ['google_replace', 'blank'];

    const nextDuration =
      typeof patch.videoDurationSec === 'number'
        ? clamp(patch.videoDurationSec, 1, 600)
        : this.config.videoDurationSec;

    const nextStart =
      typeof patch.revealStartSec === 'number'
        ? clamp(patch.revealStartSec, 0, Math.max(0, nextDuration - 0.1))
        : this.config.revealStartSec;
    const nextEnd =
      typeof patch.revealEndSec === 'number'
        ? clamp(patch.revealEndSec, Math.min(nextStart + 0.2, nextDuration), nextDuration)
        : Math.max(this.config.revealEndSec, Math.min(nextStart + 0.2, nextDuration));

    const rawUrl =
      typeof patch.customVideoUrl === 'string'
        ? patch.customVideoUrl.trim().slice(0, 600)
        : this.config.customVideoUrl;
    const safeUrl =
      rawUrl === '' || /^https?:\/\//i.test(rawUrl) || rawUrl.startsWith('/') ? rawUrl : '';

    this.config = {
      ...this.config,
      revealStartSec: Number(nextStart.toFixed(2)),
      revealEndSec: Number(nextEnd.toFixed(2)),
      overlayX:
        typeof patch.overlayX === 'number'
          ? Number(clamp(patch.overlayX, 0.05, 0.95).toFixed(4))
          : this.config.overlayX,
      overlayY:
        typeof patch.overlayY === 'number'
          ? Number(clamp(patch.overlayY, 0.05, 0.95).toFixed(4))
          : this.config.overlayY,
      overlayWidth:
        typeof patch.overlayWidth === 'number'
          ? Number(clamp(patch.overlayWidth, 0.15, 0.95).toFixed(3))
          : this.config.overlayWidth,
      overlayRotationDeg:
        typeof patch.overlayRotationDeg === 'number'
          ? Number(clamp(patch.overlayRotationDeg, -45, 45).toFixed(1))
          : this.config.overlayRotationDeg,
      overlaySkewDeg:
        typeof patch.overlaySkewDeg === 'number'
          ? Number(clamp(patch.overlaySkewDeg, -25, 25).toFixed(1))
          : this.config.overlaySkewDeg,
      fontSize:
        typeof patch.fontSize === 'number'
          ? Math.round(clamp(patch.fontSize, 18, 160))
          : this.config.fontSize,
      fontStyle:
        typeof patch.fontStyle === 'string' && validFonts.includes(patch.fontStyle as DualityFontStyle)
          ? (patch.fontStyle as DualityFontStyle)
          : this.config.fontStyle,
      inkColor: sanitizeColor(patch.inkColor, this.config.inkColor),
      blendMode:
        typeof patch.blendMode === 'string' && validBlends.includes(patch.blendMode as DualityBlendMode)
          ? (patch.blendMode as DualityBlendMode)
          : this.config.blendMode,
      opacity:
        typeof patch.opacity === 'number'
          ? Number(clamp(patch.opacity, 0.15, 1).toFixed(2))
          : this.config.opacity,
      blurPx:
        typeof patch.blurPx === 'number'
          ? Number(clamp(patch.blurPx, 0, 3).toFixed(2))
          : this.config.blurPx,
      revealAnimation:
        typeof patch.revealAnimation === 'string' &&
        validAnims.includes(patch.revealAnimation as DualityRevealAnimation)
          ? (patch.revealAnimation as DualityRevealAnimation)
          : this.config.revealAnimation,
      drawDurationSec:
        typeof patch.drawDurationSec === 'number'
          ? Number(clamp(patch.drawDurationSec, 0.25, 5).toFixed(2))
          : this.config.drawDurationSec,
      aspectMode:
        typeof patch.aspectMode === 'string' && validAspects.includes(patch.aspectMode as DualityAspectMode)
          ? (patch.aspectMode as DualityAspectMode)
          : this.config.aspectMode,
      playerSkin:
        typeof patch.playerSkin === 'string' && validSkins.includes(patch.playerSkin as DualityPlayerSkin)
          ? (patch.playerSkin as DualityPlayerSkin)
          : this.config.playerSkin,
      autoPlayOnStart:
        typeof patch.autoPlayOnStart === 'boolean'
          ? patch.autoPlayOnStart
          : this.config.autoPlayOnStart,
      loopVideo:
        typeof patch.loopVideo === 'boolean' ? patch.loopVideo : this.config.loopVideo,
      useCustomVideo:
        typeof patch.useCustomVideo === 'boolean'
          ? patch.useCustomVideo
          : this.config.useCustomVideo,
      customVideoUrl: safeUrl,
      customVideoName:
        typeof patch.customVideoName === 'string'
          ? patch.customVideoName.trim().slice(0, 120)
          : this.config.customVideoName,
      videoDurationSec: Number(nextDuration.toFixed(2)),
      secondaryTextEnabled:
        typeof patch.secondaryTextEnabled === 'boolean'
          ? patch.secondaryTextEnabled
          : this.config.secondaryTextEnabled,
      headerLabel:
        typeof patch.headerLabel === 'string'
          ? patch.headerLabel.trim().slice(0, 40)
          : this.config.headerLabel,
      transmitterVibration:
        typeof patch.transmitterVibration === 'string' &&
        validVibs.includes(patch.transmitterVibration as DualityVibrationLevel)
          ? (patch.transmitterVibration as DualityVibrationLevel)
          : this.config.transmitterVibration,
      spectatorMode:
        typeof patch.spectatorMode === 'string' &&
        validSpecModes.includes(patch.spectatorMode as DualitySpectatorMode)
          ? (patch.spectatorMode as DualitySpectatorMode)
          : this.config.spectatorMode,
      calculatorTheme:
        typeof patch.calculatorTheme === 'string' &&
        validCalcThemes.includes(patch.calculatorTheme as DualityCalcTheme)
          ? (patch.calculatorTheme as DualityCalcTheme)
          : this.config.calculatorTheme,
      afterVanishAction:
        typeof patch.afterVanishAction === 'string' &&
        validAfterVanish.includes(patch.afterVanishAction as DualityAfterVanish)
          ? (patch.afterVanishAction as DualityAfterVanish)
          : this.config.afterVanishAction,
      shatterAfterVideoEndSec:
        typeof patch.shatterAfterVideoEndSec === 'number'
          ? Number(clamp(patch.shatterAfterVideoEndSec, 0.2, 6).toFixed(1))
          : this.config.shatterAfterVideoEndSec,
      showFakeGallery:
        typeof patch.showFakeGallery === 'boolean'
          ? patch.showFakeGallery
          : this.config.showFakeGallery,
      galleryFolderName:
        typeof patch.galleryFolderName === 'string' && patch.galleryFolderName.trim()
          ? patch.galleryFolderName.trim().slice(0, 32)
          : this.config.galleryFolderName,
      startOnCalculator:
        typeof patch.startOnCalculator === 'boolean'
          ? patch.startOnCalculator
          : this.config.startOnCalculator,
      openerMode:
        typeof patch.openerMode === 'string' &&
        validOpenerModes.includes(patch.openerMode as DualityOpenerMode)
          ? (patch.openerMode as DualityOpenerMode)
          : this.config.openerMode,
      mirrorCalcToSpectator:
        typeof patch.mirrorCalcToSpectator === 'boolean'
          ? patch.mirrorCalcToSpectator
          : this.config.mirrorCalcToSpectator,
      hiddenPresetIds: Array.isArray(patch.hiddenPresetIds)
        ? patch.hiddenPresetIds.filter((id): id is string =>
            typeof id === 'string' && VALID_DUALITY_PRESET_IDS.includes(id as DualityPresetId)
          )
        : this.config.hiddenPresetIds,
      keyframes:
        patch.keyframes !== undefined
          ? sanitizeKeyframes(patch.keyframes, nextDuration)
          : this.config.keyframes,
    };

    const state = this.getPublicState();
    this.broadcastAll({ type: 'duality:state', state });
    return state;
  }

  pushPrediction(input: {
    text?: string;
    subtext?: string;
    mode?: DualityPredictionMode;
    strokes?: DualityStroke[];
    recordHistory?: boolean;
    originId?: string;
  }): DualityPublicState {
    const validModes: DualityPredictionMode[] = ['text', 'drawing', 'both'];
    if (typeof input.text === 'string') {
      this.predictionText = input.text.trim().slice(0, 80);
    }
    if (typeof input.subtext === 'string') {
      this.predictionSubtext = input.subtext.trim().slice(0, 60);
    }
    if (input.strokes !== undefined) {
      this.drawingStrokes = sanitizeStrokes(input.strokes);
    }
    if (typeof input.mode === 'string' && validModes.includes(input.mode)) {
      this.predictionMode = input.mode;
    }

    this.predictionOriginId =
      typeof input.originId === 'string' ? input.originId.trim().slice(0, 64) : '';
    this.predictionSeq += 1;
    this.predictionUpdatedAt = Date.now();

    const shouldRecord = input.recordHistory !== false;
    if (shouldRecord && (this.predictionText || this.drawingStrokes.length > 0)) {
      const entry: DualityHistoryItem = {
        id: `dp_${this.predictionSeq}_${this.predictionUpdatedAt}`,
        text: this.predictionText,
        subtext: this.predictionSubtext,
        mode: this.predictionMode,
        strokeCount: this.drawingStrokes.length,
        sentAt: this.predictionUpdatedAt,
      };
      this.history = [entry, ...this.history].slice(0, 12);
    }

    const state = this.getPublicState();
    this.broadcastAll({
      type: 'duality:prediction',
      predictionText: this.predictionText,
      predictionSubtext: this.predictionSubtext,
      predictionMode: this.predictionMode,
      drawingStrokes: this.drawingStrokes,
      predictionSeq: this.predictionSeq,
      predictionOriginId: this.predictionOriginId,
      predictionUpdatedAt: this.predictionUpdatedAt,
      history: state.history,
    });
    return state;
  }

  issuePlaybackCommand(
    action: DualityPlaybackCommand['action'],
    timeSec?: number
  ): DualityPublicState {
    const valid: DualityPlaybackCommand['action'][] = [
      'play',
      'pause',
      'restart',
      'seek',
      'reveal_now',
    ];
    if (!valid.includes(action)) return this.getPublicState();
    this.playbackSeq += 1;
    this.playbackCommand = {
      action,
      seq: this.playbackSeq,
      timeSec:
        typeof timeSec === 'number'
          ? clamp(timeSec, 0, Math.max(1, this.config.videoDurationSec))
          : undefined,
      issuedAt: Date.now(),
    };
    this.broadcastAll({ type: 'duality:playback', command: this.playbackCommand });
    return this.getPublicState();
  }

  setRoutineLocked(locked: boolean): DualityPublicState {
    this.routineLocked = Boolean(locked);
    const state = this.getPublicState();
    this.broadcastAll({ type: 'duality:state', state });
    return state;
  }

  triggerTeleport(input: {
    eventId?: string;
    throwDirection?: DualityThrowDirection;
  }): DualityPublicState {
    const validDirs: DualityThrowDirection[] = ['left', 'right', 'up', 'down'];
    const dir: DualityThrowDirection =
      input.throwDirection && validDirs.includes(input.throwDirection)
        ? input.throwDirection
        : 'up';
    const issuedAt = Date.now();
    const eventId =
      typeof input.eventId === 'string' && input.eventId.trim()
        ? input.eventId.trim().slice(0, 64)
        : `dt_${issuedAt}_${Math.random().toString(36).slice(2, 8)}`;

    this.phase = 'teleported';
    this.shatterRequestedAt = null;
    this.lastTeleport = {
      eventId,
      throwDirection: dir,
      predictionText: this.predictionText,
      predictionSubtext: this.predictionSubtext,
      predictionMode: this.predictionMode,
      drawingStrokes: this.drawingStrokes,
      videoUrl: this.config.customVideoUrl || '',
      useCustomVideo: this.config.useCustomVideo,
      issuedAt,
    };

    const state = this.getPublicState();
    this.broadcastAll({
      type: 'duality:teleported',
      teleport: this.lastTeleport,
      phase: this.phase,
    });
    return state;
  }

  triggerShatter(): DualityPublicState {
    this.shatterRequestedAt = Date.now();
    this.broadcastAll({
      type: 'duality:shatter_now',
      shatterRequestedAt: this.shatterRequestedAt,
    });
    return this.getPublicState();
  }

  markSpectatorVanished(): DualityPublicState {
    this.phase = 'vanished';
    this.lastTeleport = null;
    this.history = [];
    const state = this.getPublicState();
    this.broadcastAll({ type: 'duality:state', state });
    return state;
  }

  resetSession(): DualityPublicState {
    this.predictionText = '';
    this.predictionSubtext = '';
    this.drawingStrokes = [];
    this.predictionMode = 'text';
    this.predictionOriginId = '';
    this.predictionSeq += 1;
    this.predictionUpdatedAt = Date.now();
    this.phase = 'idle';
    this.lastTeleport = null;
    this.shatterRequestedAt = null;
    this.history = [];
    this.playbackSeq += 1;
    this.playbackCommand = {
      action: 'restart',
      seq: this.playbackSeq,
      timeSec: 0,
      issuedAt: Date.now(),
    };
    const state = this.getPublicState();
    this.broadcastAll({ type: 'duality:state', state });
    return state;
  }

  private broadcastCounts(): void {
    const msg = {
      type: 'duality:counts',
      playerCount: this.playerSockets.size,
      transmitterCount: this.txSockets.size,
    };
    this.broadcastAll(msg);
  }

  private broadcastAll(payload: unknown): void {
    const serialized = JSON.stringify(payload);
    for (const ws of this.playerSockets) {
      this.sendRaw(ws, serialized);
    }
    for (const ws of this.txSockets) {
      this.sendRaw(ws, serialized);
    }
  }

  private sendJson(ws: WebSocket, payload: unknown): void {
    this.sendRaw(ws, JSON.stringify(payload));
  }

  private sendRaw(ws: WebSocket, serialized: string): void {
    try {
      if (ws.readyState === 1) {
        ws.send(serialized);
      }
    } catch {
      // ignore disconnected sockets
    }
  }
}
