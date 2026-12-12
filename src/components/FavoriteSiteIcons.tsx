import React from 'react';
import type { SyncRevealTargetMode } from '../server/syncRevealHub.ts';

export interface FavoriteSiteConfig {
  id: 'google' | 'imdb' | 'amazon' | 'youtube' | 'ebay' | 'instagram' | 'facebook' | 'twitter' | 'wikipedia';
  label: string;
  mode: SyncRevealTargetMode;
}

export const FAVORITE_SITES: FavoriteSiteConfig[] = [
  { id: 'google', label: 'Google', mode: 'google' },
  { id: 'imdb', label: 'Imdb', mode: 'imdb' },
  { id: 'amazon', label: 'Amazon', mode: 'amazon' },
  { id: 'youtube', label: 'Youtube', mode: 'youtube' },
  { id: 'ebay', label: 'eBay', mode: 'ebay' },
  { id: 'instagram', label: 'Instagram', mode: 'instagram' },
  { id: 'facebook', label: 'Facebook', mode: 'facebook' },
  { id: 'twitter', label: 'Twitter', mode: 'twitter' },
  { id: 'wikipedia', label: 'Wikipedia', mode: 'wikipedia' },
];

export function FavoriteSiteIcon({ id }: { id: FavoriteSiteConfig['id'] }) {
  switch (id) {
    case 'google':
      return (
        <div className="w-[62px] h-[62px] sm:w-[68px] sm:h-[68px] rounded-full bg-white shadow-[0_2px_10px_rgba(0,0,0,0.09)] flex items-center justify-center overflow-hidden">
          <svg viewBox="0 0 48 48" className="w-[54px] h-[54px]" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
          </svg>
        </div>
      );

    case 'imdb':
      return (
        <div className="w-[62px] h-[62px] sm:w-[68px] sm:h-[68px] rounded-full bg-white shadow-[0_2px_10px_rgba(0,0,0,0.09)] flex items-center justify-center overflow-hidden">
          <div className="w-full py-1.5 bg-[#F5C518] flex items-center justify-center">
            <span className="text-[#121212] font-black text-[17px] tracking-tight leading-none select-none">
              IMDb
            </span>
          </div>
        </div>
      );

    case 'amazon':
      return (
        <div className="w-[62px] h-[62px] sm:w-[68px] sm:h-[68px] rounded-full bg-white shadow-[0_2px_10px_rgba(0,0,0,0.09)] flex items-center justify-center overflow-hidden">
          <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
            <text
              x="32"
              y="42"
              textAnchor="middle"
              fill="#1E232A"
              fontFamily="system-ui, -apple-system, sans-serif"
              fontWeight="800"
              fontSize="40"
            >
              a
            </text>
            <path
              d="M14 47c10 7.5 25 7.5 35.5 0.5"
              fill="none"
              stroke="#FF9900"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M45 45.2l5.8 0.5-1.5 5.4"
              fill="none"
              stroke="#FF9900"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );

    case 'youtube':
      return (
        <div className="w-[62px] h-[62px] sm:w-[68px] sm:h-[68px] rounded-full bg-white shadow-[0_2px_10px_rgba(0,0,0,0.09)] flex items-center justify-center overflow-hidden">
          <svg viewBox="0 0 64 64" className="w-[50px] h-[50px]" aria-hidden="true">
            <rect x="6" y="15" width="52" height="34" rx="10" fill="#FF0000" />
            <polygon points="27,24 27,40 41,32" fill="#FFFFFF" />
          </svg>
        </div>
      );

    case 'ebay':
      return (
        <div className="w-[62px] h-[62px] sm:w-[68px] sm:h-[68px] rounded-full bg-white shadow-[0_2px_10px_rgba(0,0,0,0.09)] flex items-center justify-center overflow-hidden">
          <span className="font-bold text-[19px] tracking-tighter leading-none select-none">
            <span className="text-[#E53238]">e</span>
            <span className="text-[#0064D2]">b</span>
            <span className="text-[#F5AF02]">a</span>
            <span className="text-[#86B817]">y</span>
          </span>
        </div>
      );

    case 'instagram':
      return (
        <div className="w-[62px] h-[62px] sm:w-[68px] sm:h-[68px] rounded-full shadow-[0_2px_10px_rgba(0,0,0,0.12)] flex items-center justify-center overflow-hidden">
          <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
            <defs>
              <radialGradient id="ig-grad-circle" cx="30%" cy="107%" r="120%">
                <stop offset="0%" stopColor="#FDF497" />
                <stop offset="5%" stopColor="#FDF497" />
                <stop offset="45%" stopColor="#FD5949" />
                <stop offset="60%" stopColor="#D6249F" />
                <stop offset="90%" stopColor="#285AEB" />
              </radialGradient>
            </defs>
            <circle cx="32" cy="32" r="32" fill="url(#ig-grad-circle)" />
            <rect
              x="16"
              y="16"
              width="32"
              height="32"
              rx="9"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="3.5"
            />
            <circle cx="32" cy="32" r="7.5" fill="none" stroke="#FFFFFF" strokeWidth="3.5" />
            <circle cx="41.8" cy="22.2" r="2.3" fill="#FFFFFF" />
          </svg>
        </div>
      );

    case 'facebook':
      return (
        <div className="w-[62px] h-[62px] sm:w-[68px] sm:h-[68px] rounded-full bg-[#3B5998] shadow-[0_2px_10px_rgba(0,0,0,0.12)] flex items-end justify-center overflow-hidden">
          <svg viewBox="0 0 48 48" className="w-[46px] h-[46px]" aria-hidden="true">
            <path
              fill="#FFFFFF"
              d="M27.5 48V28.5h6.5l1-7.6h-7.5v-4.8c0-2.2.6-3.7 3.8-3.7h4V5.6c-.7-.1-3.1-.3-5.9-.3-5.8 0-9.8 3.5-9.8 10v5.6h-6.6v7.6h6.6V48h7.9z"
            />
          </svg>
        </div>
      );

    case 'twitter':
      return (
        <div className="w-[62px] h-[62px] sm:w-[68px] sm:h-[68px] rounded-full bg-[#55ACEE] shadow-[0_2px_10px_rgba(0,0,0,0.12)] flex items-center justify-center overflow-hidden">
          <svg viewBox="0 0 48 48" className="w-[34px] h-[34px]" aria-hidden="true">
            <path
              fill="#FFFFFF"
              d="M42 13.6c-1.3.6-2.7 1-4.2 1.2 1.5-.9 2.7-2.3 3.2-4-1.4.8-3 1.4-4.7 1.8-1.3-1.4-3.3-2.3-5.4-2.3-4.1 0-7.4 3.3-7.4 7.4 0 .6.1 1.1.2 1.7-6.1-.3-11.6-3.2-15.2-7.7-.6 1.1-1 2.4-1 3.7 0 2.6 1.3 4.8 3.3 6.2-1.2 0-2.3-.4-3.3-.9v.1c0 3.6 2.5 6.6 5.9 7.3-.6.2-1.3.3-1.9.3-.5 0-.9 0-1.4-.1.9 3 3.7 5.1 6.9 5.2-2.5 2-5.7 3.2-9.2 3.2-.6 0-1.2 0-1.8-.1 3.3 2.1 7.2 3.3 11.4 3.3 13.6 0 21.1-11.3 21.1-21.1v-1c1.4-1 2.7-2.3 3.7-3.8z"
            />
          </svg>
        </div>
      );

    case 'wikipedia':
    default:
      return (
        <div className="w-[62px] h-[62px] sm:w-[68px] sm:h-[68px] rounded-full bg-[#F2F3F5] shadow-[0_2px_10px_rgba(0,0,0,0.09)] flex items-center justify-center overflow-hidden">
          <span className="font-serif text-[#2C2C2E] text-[32px] leading-none select-none">
            W
          </span>
        </div>
      );
  }
}
