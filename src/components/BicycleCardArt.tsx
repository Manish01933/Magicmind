import React, { useEffect, useId, useRef } from 'react';
import { type CardRank, type CardSuit } from '../server/deckTeleportHub.ts';

export const BICYCLE_DECK_ART_URL = '/assets/aistudio/_001-100___20__8df7c3e9.jpg';

export function isRedSuit(suit: CardSuit): boolean {
  return suit === 'hearts' || suit === 'diamonds';
}

export const GENUINE_LARGE_CARD_WIDTH = 'min(80vw, 52dvh, 330px)';

const LINEN_TEXTURE_STYLE: React.CSSProperties = {
  backgroundImage:
    'repeating-linear-gradient(0deg, rgba(0,0,0,0.016) 0px, rgba(0,0,0,0.016) 1px, transparent 1px, transparent 3px), repeating-linear-gradient(90deg, rgba(0,0,0,0.014) 0px, rgba(0,0,0,0.014) 1px, transparent 1px, transparent 3px)',
};

/**
 * Crisp USPC-proportioned vector Suit Pip SVG for Spades, Hearts, Diamonds, Clubs.
 */
function SuitPipSvg({
  suit,
  color,
  className = '',
}: {
  suit: CardSuit;
  color: string;
  className?: string;
}) {
  switch (suit) {
    case 'spades':
      return (
        <svg viewBox="0 0 100 112" className={className} aria-hidden="true">
          <path
            fill={color}
            d="M50 4 C35 28 10 44 10 66 C10 82 22 92 35 92 C42 92 47 88 49 83 C49 94 45 103 36 108 L64 108 C55 103 51 94 51 83 C53 88 58 92 65 92 C78 92 90 82 90 66 C90 44 65 28 50 4 Z"
          />
        </svg>
      );
    case 'hearts':
      return (
        <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
          <path
            fill={color}
            d="M50 92 C48 90 8 61 8 32 C8 16 20 6 33 6 C42 6 48 11 50 18 C52 11 58 6 67 6 C80 6 92 16 92 32 C92 61 52 90 50 92 Z"
          />
        </svg>
      );
    case 'diamonds':
      return (
        <svg viewBox="0 0 100 112" className={className} aria-hidden="true">
          <path
            fill={color}
            d="M50 4 C59 24 72 41 90 56 C72 71 59 88 50 108 C41 88 28 71 10 56 C28 41 41 24 50 4 Z"
          />
        </svg>
      );
    case 'clubs':
    default:
      return (
        <svg viewBox="0 0 100 108" className={className} aria-hidden="true">
          <circle cx="50" cy="27" r="21" fill={color} />
          <circle cx="26" cy="60" r="20" fill={color} />
          <circle cx="74" cy="60" r="20" fill={color} />
          <path
            fill={color}
            d="M44 58 L56 58 L54 78 C55 91 59 99 66 104 L34 104 C41 99 45 91 46 78 Z"
          />
        </svg>
      );
  }
}

/**
 * Classic Bicycle 808 Red Rider Back Tuck Box Front (with stacked card depth underneath).
 */
export function BicycleDeckBox({ className = '' }: { className?: string }) {
  return (
    <div
      className={`relative select-none pointer-events-none ${className}`}
      style={{ aspectRatio: '5 / 7' }}
    >
      <div className="absolute inset-0 translate-x-[7px] translate-y-[9px] rounded-[14px] bg-gradient-to-br from-[#d9d5cc] via-[#ece9e1] to-[#bcb7ad] shadow-[0_26px_65px_rgba(0,0,0,0.85)]" />
      <div className="absolute inset-0 translate-x-[4px] translate-y-[5px] rounded-[14px] bg-[#f4f1ea] border border-black/15" />

      <div className="relative w-full h-full rounded-[14px] overflow-hidden bg-white shadow-[0_14px_36px_rgba(0,0,0,0.7)] ring-1 ring-white/25">
        <img
          src={BICYCLE_DECK_ART_URL}
          alt="Bicycle Rider Back Playing Cards Deck"
          draggable={false}
          className="absolute max-w-none select-none pointer-events-none"
          style={{
            width: '272.34%',
            height: '109.09%',
            left: '-20.0%',
            top: '-4.85%',
          }}
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(135deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 42%, rgba(0,0,0,0.12) 100%)',
          }}
        />
      </div>
    </div>
  );
}

/**
 * Authentic Red Bicycle 808 Rider Back Card Design:
 * Crisp ivory linen white border, crimson red (#CE1624) ornate scroll filigree frame,
 * four corner angel medallions, side rosettes, and central dual-wheel cherub bicycle motif.
 */
export function BicycleCardBack({ className = '' }: { className?: string }) {
  const red = '#CE1624';
  const paper = '#F7F4EC';

  const WheelHalf = ({ flip = false }: { flip?: boolean }) => (
    <g transform={flip ? 'translate(250,350) rotate(180)' : undefined}>
      {/* Corner Scroll Medallion Left & Right */}
      {[false, true].map((mirror, idx) => (
        <g
          key={idx}
          transform={mirror ? 'translate(250,0) scale(-1,1)' : undefined}
        >
          {/* Corner Filigree Leaf & Angel Wing Frame */}
          <path
            d="M28 30 L74 30 C64 42 52 54 40 66 L28 66 Z"
            fill={red}
            opacity="0.16"
          />
          <circle cx="48" cy="48" r="17" fill={paper} stroke={red} strokeWidth="2.2" />
          <circle cx="48" cy="48" r="13" fill="none" stroke={red} strokeWidth="1" strokeDasharray="2 1.8" />
          {/* Cherub Silhouette inside Corner Medallion */}
          <circle cx="46" cy="43" r="3.4" fill={red} />
          <path
            d="M42 47 C38 50 38 56 44 58 C49 58 54 55 56 49 C53 48 50 49 48 47 Z"
            fill={red}
          />
          <path
            d="M48 44 C54 39 60 40 58 47 C55 48 51 47 48 44 Z"
            fill="none"
            stroke={red}
            strokeWidth="1.4"
          />
          {/* Corner Acanthus Scrolls */}
          <path
            d="M66 31 C80 31 86 43 75 49 C69 52 65 47 68 43 M31 66 C31 80 43 86 49 75 C52 69 47 65 43 68"
            fill="none"
            stroke={red}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M84 32 C98 32 104 42 94 48 C88 51 85 45 89 42"
            fill="none"
            stroke={red}
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <path
            d="M32 84 C32 98 42 104 48 94 C51 88 45 85 42 89"
            fill="none"
            stroke={red}
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </g>
      ))}

      {/* Top Central Spade-Crest Medallion */}
      <path
        d="M125 32 C142 42 154 58 144 72 C137 80 129 76 125 69 C121 76 113 80 106 72 C96 58 108 42 125 32 Z"
        fill={red}
      />
      <path
        d="M125 38 C137 46 146 58 139 68 C134 74 128 70 125 64 C122 70 116 74 111 68 C104 58 113 46 125 38 Z"
        fill={paper}
      />
      <path
        d="M125 43 C133 49 139 58 134 65 C130 69 127 66 125 62 C123 66 120 69 116 65 C111 58 117 49 125 43 Z"
        fill={red}
      />
      {/* Top Scroll Band */}
      <path
        d="M82 60 C96 50 106 54 109 64 M168 60 C154 50 144 54 141 64"
        fill="none"
        stroke={red}
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Side Rosette Medallions */}
      {[false, true].map((right, i) => {
        const cx = right ? 204 : 46;
        return (
          <g key={i}>
            <circle cx={cx} cy="175" r="15" fill={paper} stroke={red} strokeWidth="2" />
            <circle cx={cx} cy="175" r="10.5" fill={red} />
            <circle cx={cx} cy="175" r="4" fill={paper} />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <line
                key={deg}
                x1={cx}
                y1="175"
                x2={cx + Math.cos((deg * Math.PI) / 180) * 10}
                y2={175 + Math.sin((deg * Math.PI) / 180) * 10}
                stroke={paper}
                strokeWidth="1.2"
              />
            ))}
            <path
              d={`M${cx} 154 C${cx - 8} 138 ${cx + 8} 128 ${cx} 112`}
              fill="none"
              stroke={red}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        );
      })}

      {/* Upper Spoked Bicycle Wheel + Cherub Rider */}
      <g>
        <circle cx="125" cy="128" r="52" fill={red} />
        <circle cx="125" cy="128" r="49" fill="none" stroke={paper} strokeWidth="1.4" />
        <circle cx="125" cy="128" r="45.5" fill="none" stroke={paper} strokeWidth="1" strokeDasharray="3 2" />
        <circle cx="125" cy="128" r="39" fill={red} stroke={paper} strokeWidth="1.4" />
        {/* 24 Crisp White Bicycle Wheel Spokes */}
        {Array.from({ length: 24 }).map((_, sIdx) => {
          const ang = (sIdx * 15 * Math.PI) / 180;
          return (
            <line
              key={sIdx}
              x1={125 + Math.cos(ang) * 9}
              y1={128 + Math.sin(ang) * 9}
              x2={125 + Math.cos(ang) * 38}
              y2={128 + Math.sin(ang) * 38}
              stroke={paper}
              strokeWidth="1.25"
              opacity="0.92"
            />
          );
        })}
        {/* Inner Wheel Hub Ring & Cherub Rider Medallion */}
        <circle cx="125" cy="128" r="14" fill={paper} stroke={red} strokeWidth="1.6" />
        <circle cx="125" cy="128" r="10.5" fill={red} />
        {/* Stylized Cherub on Bike */}
        <circle cx="125" cy="122" r="2.8" fill={paper} />
        <path
          d="M119 128 C121 125 129 125 131 128 L128 134 L122 134 Z"
          fill={paper}
        />
        <path
          d="M116 123 C119 119 122 121 123 125 M134 123 C131 119 128 121 127 125"
          fill="none"
          stroke={paper}
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </g>
    </g>
  );

  return (
    <div
      className={`relative w-full h-full rounded-[14px] overflow-hidden bg-[#F7F4EC] ring-1 ring-black/20 select-none ${className}`}
      style={LINEN_TEXTURE_STYLE}
    >
      <svg
        viewBox="0 0 250 350"
        className="w-full h-full block"
        aria-label="Bicycle Rider Back Playing Card"
      >
        {/* Ivory Card Background */}
        <rect x="0" y="0" width="250" height="350" fill={paper} />

        {/* Outer Crimson Frame */}
        <rect
          x="18"
          y="20"
          width="214"
          height="310"
          rx="4"
          fill="none"
          stroke={red}
          strokeWidth="2.6"
        />
        {/* Inner Dot-Bead Frame */}
        <rect
          x="22.5"
          y="24.5"
          width="205"
          height="301"
          rx="2.5"
          fill="none"
          stroke={red}
          strokeWidth="1.4"
          strokeDasharray="2.2 2"
        />
        {/* Filigree Border Field */}
        <rect
          x="26"
          y="28"
          width="198"
          height="294"
          fill={red}
          opacity="0.06"
        />
        <rect
          x="26"
          y="28"
          width="198"
          height="294"
          fill="none"
          stroke={red}
          strokeWidth="1.6"
        />

        {/* Repeating Side Lattice Flourishes */}
        {[88, 108, 242, 262].map((y) => (
          <g key={y}>
            <circle cx="34" cy={y} r="3.2" fill={red} />
            <circle cx="216" cy={y} r="3.2" fill={red} />
          </g>
        ))}

        {/* Top & Bottom Symmetrical Rider Back Halves */}
        <WheelHalf />
        <WheelHalf flip />

        {/* Central Propeller / Crank Axle Medallion bridging the two wheels */}
        <g>
          <ellipse cx="125" cy="175" rx="34" ry="12" fill={paper} stroke={red} strokeWidth="1.8" />
          <ellipse cx="125" cy="175" rx="28" ry="8" fill={red} />
          <line x1="94" y1="175" x2="156" y2="175" stroke={paper} strokeWidth="2.2" />
          <circle cx="125" cy="175" r="7.5" fill={paper} stroke={red} strokeWidth="1.8" />
          <circle cx="125" cy="175" r="3.2" fill={red} />
        </g>
      </svg>

      {/* Linen Air-Cushion Sheen */}
      <div
        className="absolute inset-0 pointer-events-none rounded-[14px]"
        style={{
          ...LINEN_TEXTURE_STYLE,
          background:
            'linear-gradient(132deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 45%, rgba(0,0,0,0.08) 100%)',
        }}
      />
    </div>
  );
}

/**
 * Iconic Bicycle 808® Ace of Spades Artwork matching the user's photo:
 * BICYCLE® + 808® header, ornate scalloped spade with Statue vignette, and
 * THE UNITED STATES PLAYING CARD COMPANY / MADE IN U.S.A. / 4324-E1650H footer.
 */
function BicycleAceOfSpadesCenter({ mode }: { mode: 'thumb' | 'grid' | 'large' }) {
  const showFullText = mode === 'large';
  const showHeader = mode !== 'thumb';

  return (
    <div className="w-full h-full flex flex-col items-center justify-between py-[4%] text-[#18181B]">
      {/* BICYCLE® 808® Brand Header */}
      {showHeader ? (
        <div className="text-center leading-none pt-[2%]">
          <p
            className={`font-serif font-bold tracking-[0.06em] ${
              mode === 'grid' ? 'text-[11px]' : 'text-[22px]'
            }`}
          >
            B<span className="text-[0.82em]">ICYCL</span>E
            <sup className="text-[0.42em] font-sans ml-0.5">®</sup>
          </p>
          <p
            className={`font-sans font-semibold tracking-[0.12em] mt-0.5 ${
              mode === 'grid' ? 'text-[7px]' : 'text-[12px]'
            }`}
          >
            808<sup className="text-[0.65em]">®</sup>
          </p>
        </div>
      ) : (
        <div />
      )}

      {/* Ornate Filigree Spade with Goddess Vignette */}
      <div className="relative flex items-center justify-center w-[76%] aspect-[100/116]">
        <svg viewBox="0 0 120 138" className="w-full h-full" aria-hidden="true">
          {/* Outer Spade Silhouette */}
          <path
            fill="#18181B"
            d="M60 6 C41 34 10 53 10 81 C10 100 24 112 41 112 C50 112 56 107 58.5 101 C58 114 53 125 41 132 L79 132 C67 125 62 114 61.5 101 C64 107 70 112 79 112 C96 112 110 100 110 81 C110 53 79 34 60 6 Z"
          />
          {/* Tiny ® near right shoulder */}
          <circle cx="96" cy="54" r="3.2" fill="none" stroke="#18181B" strokeWidth="0.9" />
          <text x="96" y="55.3" textAnchor="middle" fontSize="4.4" fontWeight="700" fill="#18181B">
            R
          </text>

          {/* Inner Scalloped Dotted Filigree Border */}
          <path
            fill="none"
            stroke="#F6F3EC"
            strokeWidth="2.2"
            strokeDasharray="2.5 2.4"
            d="M60 15 C44 40 18 57 18 81 C18 96 29 105 42 105 C51 105 56 100 60 93 C64 100 69 105 78 105 C91 105 102 96 102 81 C102 57 76 40 60 15 Z"
          />
          {/* Inner Floral Scroll Accent on Lobes */}
          <circle cx="38" cy="83" r="13" fill="none" stroke="#F6F3EC" strokeWidth="0.9" opacity="0.65" />
          <circle cx="82" cy="83" r="13" fill="none" stroke="#F6F3EC" strokeWidth="0.9" opacity="0.65" />

          {/* Central Oval Engraving Medallion */}
          <ellipse cx="60" cy="68" rx="18" ry="24" fill="#F6F3EC" stroke="#18181B" strokeWidth="1.4" />
          <ellipse cx="60" cy="68" rx="15.5" ry="21.5" fill="none" stroke="#18181B" strokeWidth="0.8" />
          {/* Engraved Statue / Freedom Figure */}
          <path
            fill="none"
            stroke="#18181B"
            strokeWidth="0.7"
            opacity="0.35"
            d="M47 58 H73 M45 64 H75 M45 70 H75 M47 76 H73 M49 82 H71"
          />
          <circle cx="60" cy="57" r="3.5" fill="#18181B" />
          {/* Crown Rays */}
          <path
            stroke="#18181B"
            strokeWidth="1"
            d="M60 51 V48 M56 53 L54 50 M64 53 L66 50"
          />
          {/* Draped Classical Robe */}
          <path
            fill="#18181B"
            d="M54 62 C56 60 64 60 66 62 L69 85 L51 85 Z"
          />
          <path
            stroke="#F6F3EC"
            strokeWidth="1"
            fill="none"
            d="M57 64 L55 83 M60 63 V84 M63 64 L65 83"
          />
          {/* Pedestal Cross-Hatching */}
          <path
            stroke="#F6F3EC"
            strokeWidth="1.2"
            d="M48 128 H72 M51 124 H69 M54 119 H66"
          />
        </svg>
      </div>

      {/* Authentic USPC Footer Text */}
      {showFullText ? (
        <div className="text-center leading-[1.18] tracking-[0.04em] pb-[1%] text-[#18181B]">
          <p className="text-[7px] font-sans font-bold uppercase">
            THE UNITED STATES PLAYING CARD COMPANY
          </p>
          <p className="text-[6.5px] font-sans font-semibold uppercase mt-0.5">
            MADE IN U.S.A.
          </p>
          <p className="text-[6.5px] font-mono-tabular font-semibold uppercase mt-0.5 opacity-80">
            4324-E1650H
          </p>
        </div>
      ) : (
        <div />
      )}
    </div>
  );
}

/**
 * Authentic Traditional Bicycle 808 Woodcut Court Artwork (Jack / Queen / King)
 * with Royal Blue outer frame, bold Yellow / Red / Blue / Black symmetrical portraits,
 * weapons/rose emblems, and opposite-corner suit pips matching Q♥ and K♣ in user's photos.
 */
function BicycleCourtArtSvg({ rank, suit }: { rank: 'J' | 'Q' | 'K'; suit: CardSuit }) {
  const red = isRedSuit(suit);
  const pipColor = red ? '#DC1D2B' : '#18181B';
  const frameBlue = '#1D4ED8';
  const gold = '#FACC15';
  const crimson = '#DC2626';
  const royalBlue = '#2563EB';
  const ink = '#141416';
  const paper = '#F6F3EC';
  const clipId = useId();

  const HalfPortrait = ({ flip = false }: { flip?: boolean }) => (
    <g transform={flip ? 'translate(160,248) rotate(180)' : undefined}>
      {/* Upper Robe / Backdrop Field */}
      <rect x="8" y="8" width="144" height="116" fill={paper} />

      {/* Royal Blue & Gold Diamond Tunic Pattern near Center */}
      <path d="M16 124 L54 78 L106 78 L144 124 Z" fill={gold} stroke={ink} strokeWidth="1.6" />
      <path d="M36 124 L60 88 L100 88 L124 124 Z" fill={crimson} stroke={ink} strokeWidth="1.5" />
      <path d="M56 124 L74 96 L86 96 L104 124 Z" fill={royalBlue} stroke={ink} strokeWidth="1.5" />
      {/* Decorative Geometric Diamonds & Trim */}
      <polygon points="80,96 87,108 80,120 73,108" fill={gold} stroke={ink} strokeWidth="1.2" />
      <circle cx="48" cy="108" r="5" fill={royalBlue} stroke={ink} strokeWidth="1.2" />
      <circle cx="112" cy="108" r="5" fill={royalBlue} stroke={ink} strokeWidth="1.2" />
      <path
        d="M24 114 H136 M32 104 H128"
        stroke={ink}
        strokeWidth="1"
        strokeDasharray="3 2"
      />

      {/* Shoulder / Cape Scroll */}
      <path
        d="M22 108 C18 86 28 74 44 76 L54 92 Z"
        fill={red ? royalBlue : crimson}
        stroke={ink}
        strokeWidth="1.5"
      />
      <path
        d="M138 108 C142 86 132 74 116 76 L106 92 Z"
        fill={red ? crimson : royalBlue}
        stroke={ink}
        strokeWidth="1.5"
      />

      {/* Face & Curly Hair / Veil */}
      <path
        d="M54 50 C42 54 42 74 52 80 L58 76 C54 66 56 56 62 52 Z"
        fill={royalBlue}
        stroke={ink}
        strokeWidth="1.3"
      />
      <path
        d="M106 50 C118 54 118 74 108 80 L102 76 C106 66 104 56 98 52 Z"
        fill={gold}
        stroke={ink}
        strokeWidth="1.3"
      />
      <ellipse cx="80" cy="64" rx="19" ry="22" fill={paper} stroke={ink} strokeWidth="1.6" />

      {/* Classical Bicycle Portrait Features (Eyes, Nose, Mouth, King Beard / Queen Veil) */}
      <path d="M68 58 Q73 55 77 58 M83 58 Q87 55 92 58" fill="none" stroke={ink} strokeWidth="1.5" />
      <circle cx="73" cy="60" r="1.4" fill={ink} />
      <circle cx="87" cy="60" r="1.4" fill={ink} />
      <path d="M80 59 L78 68 L82 69" fill="none" stroke={ink} strokeWidth="1.3" strokeLinecap="round" />
      <path d="M75 74 Q80 76 85 74" fill="none" stroke={ink} strokeWidth="1.3" strokeLinecap="round" />

      {rank === 'K' && (
        <>
          {/* King's Mustache & Curly Beard */}
          <path
            d="M68 72 C73 69 78 72 80 71 C82 72 87 69 92 72"
            fill="none"
            stroke={ink}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M62 72 C61 84 71 91 80 91 C89 91 99 84 98 72 C93 80 86 83 80 83 C74 83 67 80 62 72 Z"
            fill={paper}
            stroke={ink}
            strokeWidth="1.4"
          />
          <path d="M69 79 V86 M75 81 V88 M80 82 V89 M85 81 V88 M91 79 V86" stroke={ink} strokeWidth="1" />
        </>
      )}

      {/* Royal Headgear: Crown (K/Q) or Feathered Beret (J) */}
      {rank === 'K' ? (
        <g>
          <path
            d="M55 46 L50 24 L65 34 L80 18 L95 34 L110 24 L105 46 Z"
            fill={gold}
            stroke={ink}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <rect x="55" y="42" width="50" height="7" fill={crimson} stroke={ink} strokeWidth="1.5" />
          <circle cx="67" cy="45.5" r="1.8" fill={gold} />
          <circle cx="80" cy="45.5" r="2" fill={royalBlue} />
          <circle cx="93" cy="45.5" r="1.8" fill={gold} />
          {/* King's Horizontal Sword Blade along Top (just like K♣ photo!) */}
          <path
            d="M14 16 L88 16 L94 20 L88 24 L14 24 Z"
            fill={paper}
            stroke={ink}
            strokeWidth="1.4"
          />
          <rect x="86" y="13" width="4" height="14" fill={gold} stroke={ink} strokeWidth="1.2" />
          <rect x="90" y="17.5" width="12" height="5" fill={crimson} stroke={ink} strokeWidth="1.2" />
        </g>
      ) : rank === 'Q' ? (
        <g>
          {/* Queen's Crown & Veil */}
          <path
            d="M58 46 L55 27 L68 35 L80 21 L92 35 L105 27 L102 46 Z"
            fill={gold}
            stroke={ink}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <rect x="58" y="42" width="44" height="6" fill={royalBlue} stroke={ink} strokeWidth="1.4" />
          {/* Queen's Signature Yellow Rose & Leaf (just like Q♥ photo!) */}
          <g transform="translate(122,42)">
            <line x1="0" y1="8" x2="0" y2="30" stroke={ink} strokeWidth="1.6" />
            <circle cx="0" cy="0" r="8" fill={gold} stroke={ink} strokeWidth="1.4" />
            <circle cx="0" cy="0" r="3.5" fill={crimson} stroke={ink} strokeWidth="1.1" />
            <path d="M-8 16 Q-2 12 0 18 Q-6 20 -8 16 Z" fill={royalBlue} stroke={ink} strokeWidth="1" />
          </g>
        </g>
      ) : (
        <g>
          {/* Jack's Page Beret & Feather */}
          <path
            d="M52 46 C48 28 70 20 96 24 C108 26 112 36 105 46 Z"
            fill={crimson}
            stroke={ink}
            strokeWidth="1.6"
          />
          <rect x="54" y="41" width="52" height="6" fill={gold} stroke={ink} strokeWidth="1.4" />
          <path
            d="M104 34 C122 20 134 26 126 38 C119 42 110 38 104 34 Z"
            fill={gold}
            stroke={ink}
            strokeWidth="1.4"
          />
          {/* Jack's Halberd / Staff */}
          <line x1="28" y1="18" x2="28" y2="112" stroke={ink} strokeWidth="2.4" />
          <path
            d="M28 20 C40 20 44 34 28 38 Z"
            fill={royalBlue}
            stroke={ink}
            strokeWidth="1.4"
          />
        </g>
      )}
    </g>
  );

  return (
    <svg viewBox="0 0 160 248" className="w-full h-full block" aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <rect x="8" y="8" width="144" height="232" />
        </clipPath>
      </defs>

      {/* Court Inner Backdrop + Top/Bottom Mirrored Woodcuts */}
      <g clipPath={`url(#${clipId})`}>
        <HalfPortrait />
        <HalfPortrait flip />
        {/* Clean Diagonal Symmetry Seam Line */}
        <line x1="8" y1="124" x2="152" y2="124" stroke={ink} strokeWidth="1.2" opacity="0.55" />
      </g>

      {/* Opposite-Corner Court Suit Pips inside the Royal Blue Border (matching Q♥ & K♣!) */}
      <g transform="translate(13, 14)">
        <svg viewBox="0 0 100 112" width="24" height="27">
          {suit === 'spades' && (
            <path
              fill={pipColor}
              d="M50 4 C35 28 10 44 10 66 C10 82 22 92 35 92 C42 92 47 88 49 83 C49 94 45 103 36 108 L64 108 C55 103 51 94 51 83 C53 88 58 92 65 92 C78 92 90 82 90 66 C90 44 65 28 50 4 Z"
            />
          )}
          {suit === 'hearts' && (
            <path
              fill={pipColor}
              d="M50 92 C48 90 8 61 8 32 C8 16 20 6 33 6 C42 6 48 11 50 18 C52 11 58 6 67 6 C80 6 92 16 92 32 C92 61 52 90 50 92 Z"
            />
          )}
          {suit === 'diamonds' && (
            <path
              fill={pipColor}
              d="M50 4 C59 24 72 41 90 56 C72 71 59 88 50 108 C41 88 28 71 10 56 C28 41 41 24 50 4 Z"
            />
          )}
          {suit === 'clubs' && (
            <>
              <circle cx="50" cy="27" r="21" fill={pipColor} />
              <circle cx="26" cy="60" r="20" fill={pipColor} />
              <circle cx="74" cy="60" r="20" fill={pipColor} />
              <path
                fill={pipColor}
                d="M44 58 L56 58 L54 78 C55 91 59 99 66 104 L34 104 C41 99 45 91 46 78 Z"
              />
            </>
          )}
        </svg>
      </g>

      <g transform="translate(147, 234) rotate(180)">
        <svg viewBox="0 0 100 112" width="24" height="27">
          {suit === 'spades' && (
            <path
              fill={pipColor}
              d="M50 4 C35 28 10 44 10 66 C10 82 22 92 35 92 C42 92 47 88 49 83 C49 94 45 103 36 108 L64 108 C55 103 51 94 51 83 C53 88 58 92 65 92 C78 92 90 82 90 66 C90 44 65 28 50 4 Z"
            />
          )}
          {suit === 'hearts' && (
            <path
              fill={pipColor}
              d="M50 92 C48 90 8 61 8 32 C8 16 20 6 33 6 C42 6 48 11 50 18 C52 11 58 6 67 6 C80 6 92 16 92 32 C92 61 52 90 50 92 Z"
            />
          )}
          {suit === 'diamonds' && (
            <path
              fill={pipColor}
              d="M50 4 C59 24 72 41 90 56 C72 71 59 88 50 108 C41 88 28 71 10 56 C28 41 41 24 50 4 Z"
            />
          )}
          {suit === 'clubs' && (
            <>
              <circle cx="50" cy="27" r="21" fill={pipColor} />
              <circle cx="26" cy="60" r="20" fill={pipColor} />
              <circle cx="74" cy="60" r="20" fill={pipColor} />
              <path
                fill={pipColor}
                d="M44 58 L56 58 L54 78 C55 91 59 99 66 104 L34 104 C41 99 45 91 46 78 Z"
              />
            </>
          )}
        </svg>
      </g>

      {/* Authentic Royal Blue Thin Rectangular Frame */}
      <rect
        x="8"
        y="8"
        width="144"
        height="232"
        fill="none"
        stroke={frameBlue}
        strokeWidth="2.2"
      />
    </svg>
  );
}

interface PipCoord {
  x: number;
  y: number;
  flip?: boolean;
}

const PIP_LAYOUTS: Record<string, PipCoord[]> = {
  '2': [
    { x: 50, y: 14 },
    { x: 50, y: 86, flip: true },
  ],
  '3': [
    { x: 50, y: 14 },
    { x: 50, y: 50 },
    { x: 50, y: 86, flip: true },
  ],
  '4': [
    { x: 26, y: 15 },
    { x: 74, y: 15 },
    { x: 26, y: 85, flip: true },
    { x: 74, y: 85, flip: true },
  ],
  '5': [
    { x: 26, y: 15 },
    { x: 74, y: 15 },
    { x: 50, y: 50 },
    { x: 26, y: 85, flip: true },
    { x: 74, y: 85, flip: true },
  ],
  '6': [
    { x: 26, y: 15 },
    { x: 74, y: 15 },
    { x: 26, y: 50 },
    { x: 74, y: 50 },
    { x: 26, y: 85, flip: true },
    { x: 74, y: 85, flip: true },
  ],
  '7': [
    { x: 26, y: 15 },
    { x: 74, y: 15 },
    { x: 50, y: 32 },
    { x: 26, y: 50 },
    { x: 74, y: 50 },
    { x: 26, y: 85, flip: true },
    { x: 74, y: 85, flip: true },
  ],
  '8': [
    { x: 26, y: 15 },
    { x: 74, y: 15 },
    { x: 50, y: 32 },
    { x: 26, y: 50 },
    { x: 74, y: 50 },
    { x: 50, y: 68, flip: true },
    { x: 26, y: 85, flip: true },
    { x: 74, y: 85, flip: true },
  ],
  '9': [
    { x: 26, y: 13 },
    { x: 74, y: 13 },
    { x: 26, y: 37 },
    { x: 74, y: 37 },
    { x: 50, y: 50 },
    { x: 26, y: 63, flip: true },
    { x: 74, y: 63, flip: true },
    { x: 26, y: 87, flip: true },
    { x: 74, y: 87, flip: true },
  ],
  '10': [
    { x: 26, y: 13 },
    { x: 74, y: 13 },
    { x: 50, y: 26 },
    { x: 26, y: 38 },
    { x: 74, y: 38 },
    { x: 26, y: 62, flip: true },
    { x: 74, y: 62, flip: true },
    { x: 50, y: 74, flip: true },
    { x: 26, y: 87, flip: true },
    { x: 74, y: 87, flip: true },
  ],
};

/**
 * Authentic Bicycle 808 Poker Playing Card Face matching the user's uploaded photos:
 * - Warm ivory Air-Cushion linen cardstock
 * - Classic slab-serif Bicycle corner indices & crisp custom vector suit pips
 * - Authentic Bicycle 808® Ace of Spades with Statue engraving & USPC footer
 * - Royal-blue framed 4-color woodcut Court Cards (J/Q/K)
 */
export function BicycleCardFace({
  rank,
  suit,
  compact = false,
  size,
  className = '',
}: {
  rank: CardRank;
  suit: CardSuit;
  compact?: boolean;
  size?: 'thumb' | 'grid' | 'large';
  className?: string;
}) {
  const mode: 'thumb' | 'grid' | 'large' = size || (compact ? 'thumb' : 'large');
  const isThumb = mode === 'thumb';
  const isGrid = mode === 'grid';
  const red = isRedSuit(suit);
  const ink = red ? '#DC1D2B' : '#18181B';
  const isCourt = rank === 'J' || rank === 'Q' || rank === 'K';
  const pips = PIP_LAYOUTS[rank];

  const cornerPosTL = isThumb
    ? 'top-1 left-1'
    : isGrid
    ? 'top-1.5 left-1.5'
    : 'top-2.5 left-2.5';
  const cornerPosBR = isThumb
    ? 'bottom-1 right-1'
    : isGrid
    ? 'bottom-1.5 right-1.5'
    : 'bottom-2.5 right-2.5';
  const rankFontCls = isThumb
    ? 'text-[12px]'
    : isGrid
    ? rank === '10'
      ? 'text-[15px]'
      : 'text-[17px]'
    : rank === '10'
    ? 'text-[23px] tracking-[-0.08em]'
    : 'text-[28px]';
  const cornerPipSize = isThumb
    ? 'w-[9px] h-[10px]'
    : isGrid
    ? 'w-[12px] h-[13px]'
    : 'w-[19px] h-[21px]';
  const centerInsetCls = isThumb
    ? 'inset-x-3 inset-y-3'
    : isGrid
    ? 'inset-x-5 inset-y-5'
    : isCourt
    ? 'inset-x-[12.5%] inset-y-[7%]'
    : 'inset-x-[14%] inset-y-[10%]';

  return (
    <div
      className={`relative w-full h-full rounded-[14px] overflow-hidden bg-[#F6F3EC] ring-1 ring-black/15 select-none ${className}`}
      style={{ color: ink, ...LINEN_TEXTURE_STYLE }}
    >
      {/* Top-Left Slab-Serif Bicycle Corner Index */}
      <div
        className={`absolute ${cornerPosTL} flex flex-col items-center leading-none pointer-events-none z-10`}
      >
        <span
          className={`font-bold ${rankFontCls}`}
          style={{ fontFamily: '"Georgia", "Times New Roman", serif' }}
        >
          {rank}
        </span>
        <SuitPipSvg suit={suit} color={ink} className={`${cornerPipSize} mt-0.5`} />
      </div>

      {/* Bottom-Right Rotated Corner Index */}
      <div
        className={`absolute ${cornerPosBR} flex flex-col items-center leading-none rotate-180 pointer-events-none z-10`}
      >
        <span
          className={`font-bold ${rankFontCls}`}
          style={{ fontFamily: '"Georgia", "Times New Roman", serif' }}
        >
          {rank}
        </span>
        <SuitPipSvg suit={suit} color={ink} className={`${cornerPipSize} mt-0.5`} />
      </div>

      {/* Center Artwork */}
      <div
        className={`absolute ${centerInsetCls} flex items-center justify-center pointer-events-none`}
      >
        {rank === 'A' ? (
          suit === 'spades' ? (
            <BicycleAceOfSpadesCenter mode={mode} />
          ) : (
            <SuitPipSvg
              suit={suit}
              color={ink}
              className={
                isThumb
                  ? 'w-[28px] h-[32px]'
                  : isGrid
                  ? 'w-[46px] h-[52px]'
                  : 'w-[86px] h-[98px]'
              }
            />
          )
        ) : isCourt ? (
          <BicycleCourtArtSvg rank={rank} suit={suit} />
        ) : (
          <div className="relative w-full h-full">
            {(pips || []).map((pip, idx) => (
              <div
                key={idx}
                className="absolute"
                style={{
                  left: `${pip.x}%`,
                  top: `${pip.y}%`,
                  width: isThumb ? '12px' : isGrid ? '18px' : '21%',
                  transform: `translate(-50%, -50%)${pip.flip ? ' rotate(180deg)' : ''}`,
                }}
              >
                <SuitPipSvg suit={suit} color={ink} className="w-full h-auto block" />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Air-cushion linen finish highlight */}
      <div
        className="absolute inset-0 pointer-events-none rounded-[14px]"
        style={{
          background:
            'linear-gradient(135deg, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0) 42%, rgba(0,0,0,0.05) 100%)',
        }}
      />
    </div>
  );
}

interface CardShard {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  vRot: number;
  scale: number;
  delay: number;
  life: number;
  maxLife: number;
  sparkle: boolean;
  sparkleColor: string;
}

interface PlayingCardShatterCanvasProps {
  rank: CardRank;
  suit: CardSuit;
  onComplete: () => void;
}

function drawCanvasPip(
  ctx: CanvasRenderingContext2D,
  suit: CardSuit,
  cx: number,
  cy: number,
  size: number,
  color: string,
  flip = false
) {
  ctx.save();
  ctx.translate(cx, cy);
  if (flip) ctx.rotate(Math.PI);
  const s = size / 100;
  ctx.scale(s, s);
  ctx.translate(-50, -55);
  ctx.fillStyle = color;

  if (suit === 'diamonds') {
    ctx.beginPath();
    ctx.moveTo(50, 4);
    ctx.quadraticCurveTo(64, 34, 90, 56);
    ctx.quadraticCurveTo(64, 78, 50, 108);
    ctx.quadraticCurveTo(36, 78, 10, 56);
    ctx.quadraticCurveTo(36, 34, 50, 4);
    ctx.closePath();
    ctx.fill();
  } else if (suit === 'hearts') {
    ctx.beginPath();
    ctx.moveTo(50, 92);
    ctx.bezierCurveTo(40, 82, 8, 58, 8, 32);
    ctx.bezierCurveTo(8, 12, 26, 6, 38, 10);
    ctx.bezierCurveTo(45, 13, 49, 19, 50, 22);
    ctx.bezierCurveTo(51, 19, 55, 13, 62, 10);
    ctx.bezierCurveTo(74, 6, 92, 12, 92, 32);
    ctx.bezierCurveTo(92, 58, 60, 82, 50, 92);
    ctx.closePath();
    ctx.fill();
  } else if (suit === 'spades') {
    ctx.beginPath();
    ctx.moveTo(50, 6);
    ctx.bezierCurveTo(34, 30, 10, 46, 10, 68);
    ctx.bezierCurveTo(10, 84, 24, 93, 36, 93);
    ctx.bezierCurveTo(43, 93, 47, 89, 49, 84);
    ctx.lineTo(49, 96);
    ctx.quadraticCurveTo(44, 104, 36, 108);
    ctx.lineTo(64, 108);
    ctx.quadraticCurveTo(56, 104, 51, 96);
    ctx.lineTo(51, 84);
    ctx.bezierCurveTo(53, 89, 57, 93, 64, 93);
    ctx.bezierCurveTo(76, 93, 90, 84, 90, 68);
    ctx.bezierCurveTo(90, 46, 66, 30, 50, 6);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(50, 27, 21, 0, Math.PI * 2);
    ctx.arc(26, 60, 20, 0, Math.PI * 2);
    ctx.arc(74, 60, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(45, 58);
    ctx.lineTo(55, 58);
    ctx.lineTo(54, 82);
    ctx.quadraticCurveTo(57, 98, 66, 105);
    ctx.lineTo(34, 105);
    ctx.quadraticCurveTo(43, 98, 46, 82);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws the exact revealed Bicycle 808 card onto an offscreen canvas centered in the viewport,
 * then fractures & dissolves it into ~160 tumbling shards into pure pitch black.
 */
export function PlayingCardShatterCanvas({
  rank,
  suit,
  onComplete,
}: PlayingCardShatterCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    // Match genuine Bicycle 808 Poker (5:7) centered dimensions
    const cardW = Math.min(width * 0.80, height * 0.52, 330);
    const cardH = cardW * (7 / 5);
    const cardX = (width - cardW) / 2;
    const cardY = (height - cardH) / 2;

    const offscreen = document.createElement('canvas');
    offscreen.width = Math.round(cardW * dpr);
    offscreen.height = Math.round(cardH * dpr);
    const octx = offscreen.getContext('2d');
    if (!octx) return;
    octx.scale(dpr, dpr);

    const red = isRedSuit(suit);
    const ink = red ? '#DC1D2B' : '#18181B';

    // Ivory linen card stock
    octx.fillStyle = '#F6F3EC';
    octx.beginPath();
    octx.roundRect(0, 0, cardW, cardH, 14);
    octx.fill();
    octx.strokeStyle = 'rgba(0,0,0,0.16)';
    octx.lineWidth = 1.5;
    octx.stroke();

    // Slab-serif corner indices + crisp vector pips
    octx.fillStyle = ink;
    octx.textAlign = 'center';
    octx.textBaseline = 'top';
    const rankFontSize = rank === '10' ? cardW * 0.088 : cardW * 0.104;
    octx.font = `700 ${rankFontSize}px Georgia, "Times New Roman", serif`;
    octx.fillText(rank, cardW * 0.095, cardH * 0.032);
    drawCanvasPip(octx, suit, cardW * 0.095, cardH * 0.032 + rankFontSize * 1.28, cardW * 0.072, ink);

    octx.save();
    octx.translate(cardW, cardH);
    octx.rotate(Math.PI);
    octx.font = `700 ${rankFontSize}px Georgia, "Times New Roman", serif`;
    octx.fillText(rank, cardW * 0.095, cardH * 0.032);
    drawCanvasPip(octx, suit, cardW * 0.095, cardH * 0.032 + rankFontSize * 1.28, cardW * 0.072, ink);
    octx.restore();

    const isCourt = rank === 'J' || rank === 'Q' || rank === 'K';
    if (rank === 'A') {
      if (suit === 'spades') {
        octx.fillStyle = '#18181B';
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.font = `700 ${cardW * 0.075}px Georgia, serif`;
        octx.fillText('BICYCLE®', cardW / 2, cardH * 0.18);
        octx.font = `600 ${cardW * 0.042}px sans-serif`;
        octx.fillText('808®', cardW / 2, cardH * 0.235);
        drawCanvasPip(octx, 'spades', cardW / 2, cardH * 0.51, cardW * 0.44, '#18181B');
        octx.font = `700 ${cardW * 0.025}px sans-serif`;
        octx.fillText('THE UNITED STATES PLAYING CARD COMPANY', cardW / 2, cardH * 0.84);
        octx.fillText('MADE IN U.S.A.', cardW / 2, cardH * 0.875);
      } else {
        drawCanvasPip(octx, suit, cardW / 2, cardH / 2, cardW * 0.30, ink);
      }
    } else if (isCourt) {
      const bx = cardW * 0.15;
      const by = cardH * 0.09;
      const bw = cardW * 0.70;
      const bh = cardH * 0.82;
      // Traditional Yellow/Crimson/Royal-Blue Court Bands + Royal Blue Rectangular Frame
      octx.fillStyle = '#FACC15';
      octx.fillRect(bx + bw * 0.18, by + bh * 0.28, bw * 0.64, bh * 0.44);
      octx.fillStyle = '#DC2626';
      octx.fillRect(bx + bw * 0.26, by + bh * 0.36, bw * 0.48, bh * 0.28);
      octx.fillStyle = '#2563EB';
      octx.fillRect(bx + bw * 0.36, by + bh * 0.42, bw * 0.28, bh * 0.16);

      drawCanvasPip(octx, suit, bx + bw * 0.14, by + bh * 0.11, cardW * 0.09, ink);
      drawCanvasPip(octx, suit, bx + bw * 0.86, by + bh * 0.89, cardW * 0.09, ink, true);

      octx.strokeStyle = '#1D4ED8';
      octx.lineWidth = 2.4;
      octx.strokeRect(bx, by, bw, bh);
    } else {
      const pips = PIP_LAYOUTS[rank] || [];
      const padX = cardW * 0.15;
      const padY = cardH * 0.11;
      const innerW = cardW - padX * 2;
      const innerH = cardH - padY * 2;
      for (const pip of pips) {
        const px = padX + (pip.x / 100) * innerW;
        const py = padY + (pip.y / 100) * innerH;
        drawCanvasPip(octx, suit, px, py, cardW * 0.145, ink, Boolean(pip.flip));
      }
    }

    // Slice into ~160 crisp shards
    const cols = 10;
    const rows = 15;
    const tileW = cardW / cols;
    const tileH = cardH / rows;
    const shards: CardShard[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lx = c * tileW;
        const ly = r * tileH;
        const nx = Math.abs((c + 0.5) / cols - 0.5) * 2;
        const ny = (r + 0.5) / rows;
        const waveDelay = 0.28 + (1 - ny) * 0.72 + (1 - nx) * 0.3 + Math.random() * 0.35;
        const angle = (Math.random() - 0.5) * Math.PI * 1.5 - Math.PI / 2;
        const speed = 35 + Math.random() * 115;

        shards.push({
          sx: lx * dpr,
          sy: ly * dpr,
          sw: tileW * dpr,
          sh: tileH * dpr,
          x: cardX + lx,
          y: cardY + ly,
          vx: Math.cos(angle) * speed * (c < cols / 2 ? -0.95 : 0.95) + (Math.random() - 0.5) * 55,
          vy: -30 - Math.random() * 75,
          rotation: 0,
          vRot: (Math.random() - 0.5) * 6.5,
          scale: 1,
          delay: waveDelay,
          life: 0,
          maxLife: 1.35 + Math.random() * 0.8,
          sparkle: Math.random() < 0.42,
          sparkleColor: Math.random() < 0.5 ? '#FFF3C4' : '#FFFFFF',
        });
      }
    }

    let animId = 0;
    const startTs = performance.now();
    let lastTs = startTs;
    let done = false;

    const frame = (now: number) => {
      const elapsed = (now - startTs) / 1000;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      let alive = 0;
      for (const p of shards) {
        if (elapsed < p.delay) {
          alive += 1;
          const tremor =
            elapsed > 0.08
              ? Math.sin(elapsed * 48 + p.x) * Math.min(2.2, elapsed * 2.4)
              : 0;
          ctx.drawImage(
            offscreen,
            p.sx,
            p.sy,
            p.sw,
            p.sh,
            p.x + tremor,
            p.y,
            tileW + 0.5,
            tileH + 0.5
          );
          if (p.delay - elapsed < 0.24) {
            ctx.strokeStyle = 'rgba(255, 240, 195, 0.55)';
            ctx.lineWidth = 0.85;
            ctx.strokeRect(p.x + tremor, p.y, tileW, tileH);
          }
          continue;
        }

        p.life += dt;
        const progress = p.life / p.maxLife;
        if (progress >= 1) continue;

        alive += 1;
        p.vy += 155 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.vRot * dt;
        p.scale = Math.max(0.08, 1 - progress * 0.9);
        const alpha = Math.max(0, 1 - Math.pow(progress, 1.3));

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x + tileW / 2, p.y + tileH / 2);
        ctx.rotate(p.rotation);
        ctx.scale(p.scale, p.scale);
        ctx.drawImage(
          offscreen,
          p.sx,
          p.sy,
          p.sw,
          p.sh,
          -tileW / 2,
          -tileH / 2,
          tileW,
          tileH
        );
        if (p.sparkle && progress > 0.12 && progress < 0.88) {
          ctx.fillStyle = p.sparkleColor;
          ctx.globalAlpha = alpha * 0.85;
          ctx.beginPath();
          ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (alive === 0 && !done) {
        done = true;
        onCompleteRef.current();
        return;
      }

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(animId);
  }, [rank, suit]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block bg-black"
      aria-label="Playing card dissolving into particles"
    />
  );
}
