import React from 'react';
import {
  Bell,
  Grid3x3,
  Mic,
  MoreVertical,
  Plus,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';

export const DEFAULT_MOBILE_TRENDING_SEARCHES = [
  'ahaan panday cousin ronit kanuga',
  'oicl ao recruitment notification',
  'meta layoffs',
  'samsung galaxy s27 ultra release date',
  'quadrantids meteor shower 2027',
  'covid 19 pj 2.1',
  'oppo oneplus coloros 17 rollout',
];

const LANGUAGES_ROW_1 = ['हिन्दी', 'বাংলা', 'తెలుగు', 'मराठी', 'தமிழ்', 'ગુજરાતી', 'ಕನ್ನಡ'];
const LANGUAGES_ROW_2 = ['മലയാളം', 'ਪੰਜਾਬੀ'];

function AiSparkleIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M4 12h6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path
        d="M16.5 6.5c.35 2.05 1.45 3.15 3.5 3.5-2.05.35-3.15 1.45-3.5 3.5-.35-2.05-1.45-3.15-3.5-3.5 2.05-.35 3.15-1.45 3.5-3.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function AiSearchIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="10.5" cy="12" r="5.5" stroke="currentColor" strokeWidth="1.9" />
      <path d="M14.7 16.2L19 20.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path
        d="M18.2 3.5c.25 1.35.95 2.05 2.3 2.3-1.35.25-2.05.95-2.3 2.3-.25-1.35-.95-2.05-2.3-2.3 1.35-.25 2.05-.95 2.3-2.3Z"
        fill="currentColor"
      />
    </svg>
  );
}

function GoogleLensIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M7 4.5H6A2.5 2.5 0 0 0 3.5 7v1.5M17 4.5h1A2.5 2.5 0 0 1 20.5 7v1.5M7 19.5H6A2.5 2.5 0 0 1 3.5 17v-1.5M17 19.5h1a2.5 2.5 0 0 0 2.5-2.5v-1.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="12" cy="12.5" r="2.7" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="16.2" cy="16.2" r="1.25" fill="currentColor" />
    </svg>
  );
}

interface MobileGoogleHomeUIProps {
  query: string;
  onChangeQuery: (val: string) => void;
  onClearQuery: () => void;
  onSubmitSearch: (rawQuery?: string) => void;
  onFeelingLucky?: () => void;
  trendingItems?: string[];
  onPointerDownRoot?: (e: React.PointerEvent<HTMLDivElement>) => void;
}

export function MobileGoogleHomeUI({
  query,
  onChangeQuery,
  onClearQuery,
  onSubmitSearch,
  onFeelingLucky,
  trendingItems = DEFAULT_MOBILE_TRENDING_SEARCHES,
  onPointerDownRoot,
}: MobileGoogleHomeUIProps) {
  return (
    <div
      className="min-h-[100dvh] bg-[#202124] text-[#E8EAED] flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      onPointerDown={onPointerDownRoot}
    >
      {/* Top Google Mobile Header */}
      <header className="h-[50px] px-3.5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-5 h-full">
          <span className="text-[#BDC1C6] flex items-center justify-center pl-0.5">
            <AiSparkleIcon className="w-6 h-6" />
          </span>
          <button
            type="button"
            onClick={() => onSubmitSearch(query)}
            className="relative h-full flex items-center text-[12px] font-semibold tracking-[0.06em] text-[#8AB4F8]"
          >
            ALL
            <span className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#8AB4F8] rounded-full" />
          </button>
          <button
            type="button"
            onClick={() => onSubmitSearch(query || 'images')}
            className="h-full flex items-center text-[12px] font-medium tracking-[0.06em] text-[#9AA0A6]"
          >
            IMAGES
          </button>
        </div>

        <div className="flex items-center gap-4 pr-0.5">
          <button
            type="button"
            onClick={() => onFeelingLucky?.()}
            aria-label="Notifications"
            className="text-[#BDC1C6] p-1"
          >
            <Bell className="w-[19px] h-[19px]" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            onClick={() => onFeelingLucky?.()}
            aria-label="Apps"
            className="text-[#BDC1C6] p-1"
          >
            <Grid3x3 className="w-[19px] h-[19px]" strokeWidth={1.8} />
          </button>
          <div
            className="w-8 h-8 rounded-full p-[2px] shrink-0"
            style={{
              background:
                'conic-gradient(#EA4335 0deg 95deg, #4285F4 95deg 205deg, #34A853 205deg 290deg, #FBBC05 290deg 360deg)',
            }}
          >
            <div className="w-full h-full rounded-full bg-[#202124] p-[1.5px]">
              <div className="w-full h-full rounded-full bg-gradient-to-br from-[#34A853] via-[#1E8E3E] to-[#1A73E8] flex items-center justify-center text-[11px] font-semibold text-white">
                G
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Center Wordmark + Search Pill */}
      <main className="flex-1 flex flex-col">
        <div className="px-4 pt-12 pb-2 flex flex-col items-center">
          <div className="text-[48px] sm:text-[58px] font-medium tracking-[-0.03em] text-white select-none leading-none mb-7">
            Google
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSubmitSearch();
            }}
            className="w-full max-w-xl"
          >
            <div className="flex items-center gap-2.5 w-full h-[54px] px-4 rounded-full bg-[#303134] border border-[#3c4043]/60 focus-within:bg-[#35363a] transition">
              <span className="text-[#9AA0A6] shrink-0 pr-0.5">
                <Plus className="w-[21px] h-[21px]" strokeWidth={1.8} />
              </span>
              <input
                type="text"
                value={query}
                onChange={(e) => onChangeQuery(e.target.value)}
                aria-label="Search Google"
                className="flex-1 min-w-0 bg-transparent outline-none text-[16px] text-[#E8EAED] caret-[#8AB4F8]"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
              />
              {query.length > 0 ? (
                <button
                  type="button"
                  onClick={onClearQuery}
                  aria-label="Clear search"
                  className="p-1.5 rounded-full text-[#9AA0A6] hover:text-white active:bg-[#3c4043] shrink-0"
                >
                  <X className="w-[19px] h-[19px]" />
                </button>
              ) : (
                <div className="flex items-center gap-3.5 shrink-0 text-[#E8EAED]">
                  <button
                    type="submit"
                    aria-label="AI search"
                    className="p-0.5 text-[#E8EAED] active:opacity-75"
                  >
                    <AiSearchIcon className="w-[21px] h-[21px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSubmitSearch()}
                    aria-label="Voice search"
                    className="p-0.5 text-[#E8EAED] active:opacity-75"
                  >
                    <Mic className="w-[19px] h-[19px]" strokeWidth={1.9} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onFeelingLucky?.()}
                    aria-label="Lens"
                    className="p-0.5 text-[#E8EAED] active:opacity-75"
                  >
                    <GoogleLensIcon className="w-[20px] h-[20px]" />
                  </button>
                </div>
              )}
            </div>
          </form>

          {/* Languages */}
          <div className="mt-7 text-center space-y-2.5 max-w-md">
            <p className="text-[13px] text-[#9AA0A6]">Google offered in:</p>
            <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-2 text-[13.5px] text-[#8AB4F8]">
              {LANGUAGES_ROW_1.map((lang) => (
                <span key={lang}>{lang}</span>
              ))}
            </div>
            <div className="flex items-center justify-center gap-x-4 text-[13.5px] text-[#8AB4F8]">
              {LANGUAGES_ROW_2.map((lang) => (
                <span key={lang}>{lang}</span>
              ))}
            </div>
          </div>
        </div>

        {/* Trending Searches */}
        <section className="mt-7 px-4 w-full max-w-xl mx-auto pb-8">
          <div className="flex items-center justify-between pb-2">
            <h2 className="text-[19px] font-normal text-[#E8EAED] tracking-[-0.01em]">
              Trending searches
            </h2>
            <span className="text-[#9AA0A6] p-1">
              <MoreVertical className="w-5 h-5" />
            </span>
          </div>

          <ul className="divide-y divide-[#3c4043] border-b border-[#3c4043]">
            {trendingItems.map((item) => (
              <li key={item}>
                <button
                  type="button"
                  onClick={() => onSubmitSearch(item)}
                  className="w-full py-3.5 flex items-center gap-4 text-left active:bg-[#303134]/70 transition"
                >
                  <TrendingUp className="w-[18px] h-[18px] text-[#9AA0A6] shrink-0" strokeWidth={1.8} />
                  <span className="text-[15.5px] text-[#E8EAED] font-normal leading-snug truncate">
                    {item}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}

interface MobileGoogleResultsHeaderProps {
  query: string;
  onChangeQuery: (val: string) => void;
  onClearQuery: () => void;
  onSubmitSearch: () => void;
  onLogoClick: () => void;
}

export function MobileGoogleResultsHeader({
  query,
  onChangeQuery,
  onClearQuery,
  onSubmitSearch,
  onLogoClick,
}: MobileGoogleResultsHeaderProps) {
  return (
    <header className="border-b border-[#3c4043] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 space-y-3 bg-[#202124] sticky top-0 z-10">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onLogoClick}
          className="text-[22px] font-medium tracking-[-0.03em] text-white select-none shrink-0"
        >
          Google
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitSearch();
          }}
          className="flex-1 max-w-xl flex items-center gap-2 h-10 px-3.5 rounded-full bg-[#303134] border border-[#3c4043]/60"
        >
          <input
            type="text"
            value={query}
            onChange={(e) => onChangeQuery(e.target.value)}
            aria-label="Search Google"
            className="flex-1 min-w-0 bg-transparent outline-none text-[14px] text-[#E8EAED] caret-[#8AB4F8]"
            autoComplete="off"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={onClearQuery}
              className="p-1 rounded-full text-[#9AA0A6] hover:text-white transition"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button type="submit" aria-label="Search" className="text-[#8AB4F8] shrink-0">
            <Search className="w-4 h-4" />
          </button>
        </form>
      </div>

      <nav className="flex items-center gap-5 text-[13px] text-[#9AA0A6] pl-0 sm:pl-20">
        <span className="text-[#8AB4F8] border-b-2 border-[#8AB4F8] pb-2 -mb-3 font-medium">
          All
        </span>
        <span>Images</span>
        <span>Videos</span>
        <span>News</span>
      </nav>
    </header>
  );
}
