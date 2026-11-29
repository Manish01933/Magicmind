export type PerformanceMode =
  | 'borrowed_phone'
  | 'magician_only'
  | 'accomplice'
  | 'multi_spectator';

export type RevealAnimationStyle =
  | 'fade'
  | 'typewriter'
  | 'vault'
  | 'golden-burst'
  | 'shutter';

export type TriggerCondition =
  | 'manual'
  | 'on_select'
  | 'on_search'
  | 'delayed_3s'
  | 'gesture_only';

export type BuiltInEffectId =
  | 'web-search'
  | 'image-search'
  | 'video-search'
  | 'location-search'
  | 'word-revelation'
  | 'dictionary-memory'
  | 'celebrity-prediction'
  | 'planet-prediction'
  | 'number-prediction'
  | 'card-prediction'
  | 'drawing-prediction'
  | 'color-prediction'
  | 'custom-forced-choice'
  | 'one-ahead'
  | 'custom-creator';

export type EffectCategory =
  | 'Search & Web'
  | 'Mind & Words'
  | 'Visual & Objects'
  | 'Psychological'
  | 'Custom';

export interface MagicEffectDefinition {
  id: string;
  number: number;
  title: string;
  shortTitle: string;
  category: EffectCategory;
  description: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Pro';
  duration: string;
  setupInstructions: string[];
  performanceScript: string[];
  revealSequence: string[];
  resetSteps: string;
  errorHandlingNotes: string;
  supportsSearch?: 'web' | 'images' | 'videos' | 'locations' | 'dictionary';
  supportsForce: boolean;
  defaultForceValue: string;
  defaultChoices?: string[];
  spectatorHeading: string;
  spectatorSubheading: string;
  isCustom?: boolean;
  customImageUrl?: string;
  customTriggerCondition?: TriggerCondition;
  customRevealAnimation?: RevealAnimationStyle;
}

export interface CustomEffectRecord {
  id: string;
  ownerId: string;
  title: string;
  category: string;
  predictionText: string;
  imageUrl: string;
  choices: string[];
  triggerCondition: TriggerCondition;
  revealAnimation: RevealAnimationStyle;
  script: string;
  setupInstructions: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PerformancePresetRecord {
  id: string;
  ownerId: string;
  name: string;
  mode: PerformanceMode;
  effectId: string;
  forceEnabled: boolean;
  forceValue: string;
  revealStyle: RevealAnimationStyle;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MagicianProfileRecord {
  uid: string;
  magicianCode: string;
  displayName: string;
  email: string;
  defaultExpiryMinutes: number;
  stealthBlackout: boolean;
  hapticCues: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SessionLogRecord {
  id: string;
  ownerId: string;
  sessionCode: string;
  mode: PerformanceMode;
  effectId: string;
  spectatorCount: number;
  eventsCount: number;
  lastReveal: string;
  status: 'active' | 'completed' | 'expired';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DrawingPoint {
  x: number;
  y: number;
}

export interface DrawingStroke {
  id: string;
  color: string;
  width: number;
  points: DrawingPoint[];
}

export interface SpectatorSeat {
  spectatorId: string;
  label: string;
  connected: boolean;
  joinedAt: number;
  lastActiveAt: number;
  assignedEffectId?: string;
  latestInput?: string;
  latestMeta?: Record<string, unknown>;
  revealTriggered: boolean;
  drawingStrokes: DrawingStroke[];
}

export interface SessionEvent {
  id: string;
  timestamp: number;
  source: 'spectator' | 'magician' | 'accomplice' | 'system';
  spectatorId?: string;
  spectatorLabel?: string;
  type:
    | 'session_created'
    | 'spectator_joined'
    | 'spectator_left'
    | 'accomplice_joined'
    | 'effect_changed'
    | 'search_query'
    | 'item_selected'
    | 'drawing_updated'
    | 'one_ahead_submitted'
    | 'reveal_triggered'
    | 'interaction_confirmed'
    | 'cue_sent'
    | 'spectator_clean_exit'
    | 'session_reset'
    | 'session_ended';
  summary: string;
  delivered?: boolean;
  payload?: Record<string, unknown>;
}

export type BackExitMode = 'google_replace' | 'history_back' | 'stay';

export type SyncRevealMode = 'standby' | 'google_images' | 'amazon_product' | 'wikipedia' | 'number';

export interface SyncRevealPayload {
  mode: SyncRevealMode;
  query: string;
  updatedAt: number;
  images?: SearchImageResult[];
  wikipedia?: {
    title: string;
    description?: string;
    extract: string;
    thumbnailUrl?: string;
    url: string;
  };
  amazon?: {
    query: string;
    title: string;
    imageUrl?: string;
    priceText: string;
    rating: string;
    reviewsCount: string;
    deliveryText: string;
    amazonUrl: string;
  };
  numberData?: {
    value: string;
    digitsCount: number;
    note?: string;
  };
}

export interface PublicCustomEffectPayload {
  id: string;
  title: string;
  category: string;
  predictionText: string;
  imageUrl: string;
  choices: string[];
  triggerCondition: TriggerCondition;
  revealAnimation: RevealAnimationStyle;
}

export interface ActiveSessionState {
  sessionCode: string;
  shortSlug: string;
  fourWords: [string, string, string, string];
  fourWordPath: string;
  backExitMode: BackExitMode;
  burnAfterExit: boolean;
  slugBurned: boolean;
  magicianName: string;
  magicianId: string;
  mode: PerformanceMode;
  activeEffectId: string;
  customEffectData?: PublicCustomEffectPayload | null;
  forceEnabled: boolean;
  forceValue: string;
  forceChoices: string[];
  revealStyle: RevealAnimationStyle;
  revealOnSpectator: boolean;
  revealActive: boolean;
  revealPayload: string;
  revealImageUrl?: string;
  syncReveal?: SyncRevealPayload | null;
  confirmed: boolean;
  accompliceCue?: string;
  oneAheadStep: number;
  oneAheadPrompts: string[];
  oneAheadAnswers: Array<{ step: number; prompt: string; answer: string; spectatorLabel?: string }>;
  status: 'active' | 'ended' | 'expired';
  createdAt: number;
  expiresAt: number;
  lastDeliveryAt?: number;
  spectators: SpectatorSeat[];
  accompliceConnected: boolean;
  magicianConnected: boolean;
  events: SessionEvent[];
}

/**
 * Sanitized view sent to spectator browsers: never exposes magician force internals
 * until a reveal is explicitly triggered, and never includes secrets.
 */
export interface SpectatorSessionView {
  sessionCode: string;
  mode: PerformanceMode;
  activeEffectId: string;
  customEffectData?: {
    id: string;
    title: string;
    category: string;
    choices: string[];
    revealAnimation: RevealAnimationStyle;
  } | null;
  forceChoices: string[];
  revealStyle: RevealAnimationStyle;
  revealActive: boolean;
  revealPayload: string;
  revealImageUrl?: string;
  syncReveal?: SyncRevealPayload | null;
  confirmed: boolean;
  oneAheadStep: number;
  oneAheadPrompts: string[];
  status: 'active' | 'ended' | 'expired';
  expiresAt: number;
  seatLabel: string;
  spectatorId: string;
  backExitMode: BackExitMode;
  burnAfterExit: boolean;
  subtleLeadItem?: string;
}

export type TransmitterAction =
  | 'next_effect'
  | 'prev_effect'
  | 'trigger_reveal'
  | 'confirm_interaction'
  | 'reset_session'
  | 'toggle_force'
  | 'ping_haptic';

export interface GestureMappings {
  swipeLeft: TransmitterAction;
  swipeRight: TransmitterAction;
  swipeUp: TransmitterAction;
  swipeDown: TransmitterAction;
  doubleTap: TransmitterAction;
  longPress: TransmitterAction;
}

export interface SearchWebResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

export interface SearchImageResult {
  title: string;
  imageUrl: string;
  thumbUrl: string;
  sourceUrl: string;
  author?: string;
}

export interface SearchVideoResult {
  title: string;
  url: string;
  channel: string;
  thumbnailUrl?: string;
  videoId?: string;
  snippet?: string;
}

export interface SearchLocationResult {
  name: string;
  displayName: string;
  lat: number;
  lon: number;
  type: string;
  country?: string;
  mapUrl: string;
}

export interface DictionaryResult {
  word: string;
  phonetic?: string;
  partOfSpeech: string;
  definition: string;
  example?: string;
  synonyms: string[];
  pageEstimate: number;
}
