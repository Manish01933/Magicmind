import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Globe,
  Menu,
  Mic,
  Search,
  ShoppingCart,
  Star,
  X,
} from 'lucide-react';
import type { SearchImageResult, SyncRevealPayload } from '../types/magic.ts';

interface SyncRevealSpectatorViewProps {
  syncReveal: SyncRevealPayload | null | undefined;
  embedded?: boolean;
}

function GoogleWordmark({ size = 'lg' }: { size?: 'sm' | 'lg' }) {
  const cls = size === 'lg' ? 'text-4xl sm:text-5xl font-semibold tracking-tight' : 'text-xl font-semibold tracking-tight';
  return (
    <span className={cls} aria-label="Google">
      <span className="text-[#4285F4]">G</span>
      <span className="text-[#EA4335]">o</span>
      <span className="text-[#FBBC05]">o</span>
      <span className="text-[#4285F4]">g</span>
      <span className="text-[#34A853]">l</span>
      <span className="text-[#EA4335]">e</span>
    </span>
  );
}

export function SyncRevealSpectatorView({ syncReveal, embedded = false }: SyncRevealSpectatorViewProps) {
  const [selectedImg, setSelectedImg] = useState<SearchImageResult | null>(null);
  const [standbyInput, setStandbyInput] = useState('');

  const mode = syncReveal?.mode || 'standby';
  const query = syncReveal?.query || '';

  useEffect(() => {
    setSelectedImg(null);
  }, [syncReveal?.updatedAt, mode, query]);

  useEffect(() => {
    if (embedded || typeof document === 'undefined') return;
    const prev = document.title;
    if (mode === 'standby') {
      document.title = 'Google';
    } else if (mode === 'google_images') {
      document.title = `${query} - Google Search`;
    } else if (mode === 'amazon_product') {
      document.title = `Amazon.in : ${query}`;
    } else if (mode === 'wikipedia') {
      document.title = `${syncReveal?.wikipedia?.title || query} - Wikipedia`;
    } else if (mode === 'number') {
      document.title = `${query} - Google Search`;
    }
    return () => {
      document.title = prev;
    };
  }, [embedded, mode, query, syncReveal?.wikipedia?.title]);

  // 1. STANDBY: Natural Google Search Homepage (when phone sits face-down on table)
  if (mode === 'standby' || !query) {
    return (
      <div className={`${embedded ? 'min-h-[540px]' : 'min-h-screen'} bg-white text-slate-900 flex flex-col`}>
        <header className="px-4 py-3 flex items-center justify-between text-xs text-slate-600">
          <div className="flex items-center gap-4">
            <span className="font-medium text-[#1A73E8] border-b-2 border-[#1A73E8] pb-1">All</span>
            <span>Images</span>
          </div>
          <div className="w-8 h-8 rounded-full bg-[#1A73E8] text-white flex items-center justify-center text-xs font-medium">
            G
          </div>
        </header>

        <div className="flex-1 flex flex-col items-center justify-center px-5 pb-20">
          <div className="mb-6">
            <GoogleWordmark size="lg" />
          </div>

          <div className="w-full max-w-lg flex items-center gap-3 px-4 h-12 rounded-full border border-slate-300 shadow-sm bg-white">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={standbyInput}
              onChange={(e) => setStandbyInput(e.target.value)}
              placeholder="Search Google or type a URL"
              className="flex-1 text-sm text-slate-800 bg-transparent focus:outline-none"
            />
            <Mic className="w-4 h-4 text-[#4285F4] shrink-0" />
          </div>

          <div className="flex items-center gap-3 mt-6">
            <span className="px-4 py-2 bg-[#F8F9FA] border border-[#F8F9FA] rounded text-xs text-slate-700">
              Google Search
            </span>
            <span className="px-4 py-2 bg-[#F8F9FA] border border-[#F8F9FA] rounded text-xs text-slate-700">
              I&apos;m Feeling Lucky
            </span>
          </div>
        </div>
      </div>
    );
  }

  // 2. GOOGLE IMAGE PREDICTION
  if (mode === 'google_images') {
    const images = syncReveal?.images || [];
    return (
      <div className={`${embedded ? 'min-h-[540px]' : 'min-h-screen'} bg-white text-slate-900 flex flex-col`}>
        {/* Authentic Mobile Google Images Header */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-3.5 pt-3 pb-0">
          <div className="flex items-center justify-between mb-2.5">
            <Menu className="w-5 h-5 text-slate-500" />
            <GoogleWordmark size="sm" />
            <div className="w-7 h-7 rounded-full bg-[#1A73E8] text-white flex items-center justify-center text-xs font-medium">
              G
            </div>
          </div>

          <div className="flex items-center gap-2.5 px-3.5 h-10 rounded-full border border-slate-300 bg-white shadow-xs mb-2.5">
            <Search className="w-4 h-4 text-[#4285F4] shrink-0" />
            <span className="flex-1 text-sm text-slate-900 truncate">{query}</span>
            <Mic className="w-4 h-4 text-[#4285F4] shrink-0" />
          </div>

          <div className="flex items-center gap-5 text-xs font-medium text-slate-600 px-1 overflow-x-auto">
            <span className="pb-2 whitespace-nowrap">All</span>
            <span className="pb-2 text-[#1A73E8] border-b-2 border-[#1A73E8] whitespace-nowrap">Images</span>
            <span className="pb-2 whitespace-nowrap">Videos</span>
            <span className="pb-2 whitespace-nowrap">Shopping</span>
            <span className="pb-2 whitespace-nowrap">News</span>
          </div>
        </header>

        <main className="flex-1 p-3 max-w-4xl w-full mx-auto">
          {images.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {images.map((img, idx) => (
                <button
                  key={`${img.thumbUrl}-${idx}`}
                  type="button"
                  onClick={() => setSelectedImg(img)}
                  className="text-left group focus:outline-none"
                >
                  <div className="aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                    <img
                      src={img.thumbUrl}
                      alt={img.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                    />
                  </div>
                  <p className="text-[11px] font-medium text-slate-800 truncate mt-1">{img.title}</p>
                  <p className="text-[10px] text-slate-500 truncate">{img.author || 'Web Image'}</p>
                </button>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center space-y-3">
              <p className="text-base font-medium text-slate-800">{query}</p>
              <a
                href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(query)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1A73E8] text-white text-xs font-medium"
              >
                View Images on Google <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </main>

        {selectedImg && (
          <div
            className="fixed inset-0 z-40 bg-black/90 flex flex-col justify-between p-4"
            onClick={() => setSelectedImg(null)}
          >
            <div className="flex items-center justify-between text-white">
              <span className="text-xs truncate max-w-[75%]">{selectedImg.title}</span>
              <button type="button" onClick={() => setSelectedImg(null)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 flex items-center justify-center py-4">
              <img
                src={selectedImg.imageUrl || selectedImg.thumbUrl}
                alt={selectedImg.title}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] max-w-full rounded-lg object-contain"
                onClick={(e) => e.stopPropagation()}
              />
            </div>
            <div className="flex justify-center">
              <a
                href={selectedImg.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="px-5 py-2.5 rounded-full bg-[#8AB4F8] text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                Visit <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 3. AMAZON PRODUCT PREDICTION
  if (mode === 'amazon_product') {
    const amz = syncReveal?.amazon;
    const title = amz?.title || query;
    const amazonUrl = amz?.amazonUrl || `https://www.amazon.in/s?k=${encodeURIComponent(query)}`;
    return (
      <div className={`${embedded ? 'min-h-[540px]' : 'min-h-screen'} bg-[#EAEDED] text-slate-900 flex flex-col`}>
        {/* Authentic Amazon Mobile Header */}
        <header className="sticky top-0 z-20 bg-[#131921] text-white">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Menu className="w-5 h-5" />
              <span className="text-lg font-bold tracking-tight">
                amazon<span className="text-[#FF9900] text-sm font-normal">.in</span>
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs">Sign in</span>
              <div className="relative">
                <ShoppingCart className="w-5 h-5" />
                <span className="absolute -top-1.5 -right-1.5 text-[10px] font-bold text-[#FF9900]">0</span>
              </div>
            </div>
          </div>

          <div className="px-3 pb-2.5">
            <div className="flex items-center bg-white rounded-lg overflow-hidden h-10">
              <span className="flex-1 px-3 text-sm text-slate-900 truncate">{query}</span>
              <div className="w-11 h-10 bg-[#FEBD69] text-slate-900 flex items-center justify-center shrink-0">
                <Search className="w-4 h-4" />
              </div>
            </div>
          </div>

          <div className="bg-[#232F3E] px-3.5 py-1.5 text-xs text-slate-200 flex items-center gap-1.5">
            <span>Delivering to India · Update location</span>
          </div>
        </header>

        <main className="flex-1 p-3 max-w-2xl w-full mx-auto space-y-3">
          <p className="text-xs text-slate-600 px-1">
            1-16 of over 1,000 results for <span className="font-semibold text-[#C45500]">&ldquo;{query}&rdquo;</span>
          </p>

          {/* Featured Best Seller Product Card */}
          <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-3 shadow-xs">
            <div className="flex items-center gap-2 text-[11px] font-semibold text-white">
              <span className="px-2 py-0.5 bg-[#E67A00] rounded-sm">Best seller</span>
              <span className="text-slate-500 font-normal">Sponsored</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              <div className="sm:col-span-5 aspect-square rounded-lg bg-[#F7F8F8] flex items-center justify-center overflow-hidden p-2">
                {amz?.imageUrl ? (
                  <img
                    src={amz.imageUrl}
                    alt={title}
                    referrerPolicy="no-referrer"
                    className="max-h-52 w-full object-contain"
                  />
                ) : (
                  <div className="text-center p-4">
                    <ShoppingCart className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="text-xs font-medium text-slate-500">{query}</p>
                  </div>
                )}
              </div>

              <div className="sm:col-span-7 space-y-2">
                <h2 className="text-base font-medium text-slate-900 leading-snug">{title}</h2>

                <div className="flex items-center gap-1.5 text-xs">
                  <div className="flex items-center text-[#FFA41C]">
                    <Star className="w-3.5 h-3.5 fill-current" />
                    <Star className="w-3.5 h-3.5 fill-current" />
                    <Star className="w-3.5 h-3.5 fill-current" />
                    <Star className="w-3.5 h-3.5 fill-current" />
                    <Star className="w-3.5 h-3.5" />
                  </div>
                  <span className="font-medium text-[#007185]">{amz?.rating || '4.6'}</span>
                  <span className="text-slate-500">({amz?.reviewsCount || '1,420'})</span>
                </div>

                <div className="pt-1">
                  <p className="text-2xl font-semibold text-slate-900">{amz?.priceText || '₹1,999'}</p>
                  <p className="text-xs text-[#00A8E1] font-semibold mt-0.5">
                    ✓ prime <span className="text-slate-600 font-normal">{amz?.deliveryText || 'FREE delivery Tomorrow'}</span>
                  </p>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row gap-2">
                  <a
                    href={amazonUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 h-10 rounded-full bg-[#FFD814] hover:bg-[#F7CA00] text-slate-900 text-xs font-medium flex items-center justify-center"
                  >
                    Add to Cart
                  </a>
                  <a
                    href={amazonUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 h-10 rounded-full bg-[#FFA41C] hover:bg-[#FA8900] text-slate-900 text-xs font-medium flex items-center justify-center gap-1"
                  >
                    Buy Now <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // 4. WIKIPEDIA PREDICTION
  if (mode === 'wikipedia') {
    const wiki = syncReveal?.wikipedia;
    const title = wiki?.title || query;
    const extract = wiki?.extract || `${query} — Encyclopedia entry and factual summary.`;
    const url = wiki?.url || `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(query)}`;

    return (
      <div className={`${embedded ? 'min-h-[540px]' : 'min-h-screen'} bg-white text-[#202122] flex flex-col`}>
        {/* Authentic Wikipedia Mobile Header */}
        <header className="sticky top-0 z-20 bg-[#EAECF0] border-b border-[#C8CCD1] px-3.5 h-12 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Menu className="w-5 h-5 text-slate-700" />
            <div className="flex items-center gap-1.5">
              <Globe className="w-5 h-5 text-slate-800" />
              <span className="font-serif text-base font-bold tracking-wide text-slate-900">WIKIPEDIA</span>
            </div>
          </div>
          <Search className="w-5 h-5 text-slate-700" />
        </header>

        <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-5 space-y-4">
          <div className="border-b border-[#EAECF0] pb-2">
            <h1 className="font-serif text-2xl sm:text-3xl text-black leading-tight">{title}</h1>
            {wiki?.description && <p className="text-xs text-[#54595D] mt-1">{wiki.description}</p>}
          </div>

          <div className="flex items-center gap-4 border-b border-[#EAECF0] pb-2 text-xs font-medium text-[#54595D]">
            <span className="text-[#3366CC] border-b-2 border-[#3366CC] pb-1">Article</span>
            <span>Talk</span>
            <span className="ml-auto inline-flex items-center gap-1">
              <BookOpen className="w-3.5 h-3.5" /> English
            </span>
          </div>

          {wiki?.thumbnailUrl && (
            <div className="rounded-lg border border-[#C8CCD1] bg-[#F8F9FA] p-2">
              <img
                src={wiki.thumbnailUrl}
                alt={title}
                referrerPolicy="no-referrer"
                className="w-full max-h-64 object-contain rounded"
              />
              <p className="text-[11px] text-[#54595D] mt-1.5 text-center">{title}</p>
            </div>
          )}

          <p className="text-[15px] leading-relaxed text-[#202122] font-sans">{extract}</p>

          <div className="pt-2">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3366CC] hover:underline"
            >
              Read full article on en.wikipedia.org <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </main>
      </div>
    );
  }

  // 5. NUMBER PREDICTION (Inside clean Google Search + Result Card)
  return (
    <div className={`${embedded ? 'min-h-[540px]' : 'min-h-screen'} bg-white text-slate-900 flex flex-col`}>
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-3.5 pt-3 pb-2.5">
        <div className="flex items-center justify-between mb-2.5">
          <Menu className="w-5 h-5 text-slate-500" />
          <GoogleWordmark size="sm" />
          <div className="w-7 h-7 rounded-full bg-[#1A73E8] text-white flex items-center justify-center text-xs font-medium">
            G
          </div>
        </div>
        <div className="flex items-center gap-2.5 px-3.5 h-10 rounded-full border border-slate-300 bg-white shadow-xs">
          <Search className="w-4 h-4 text-[#4285F4] shrink-0" />
          <span className="flex-1 text-sm text-slate-900 truncate">{query}</span>
          <Mic className="w-4 h-4 text-[#4285F4] shrink-0" />
        </div>
      </header>

      <main className="flex-1 max-w-xl w-full mx-auto px-4 py-6 space-y-4">
        <p className="text-xs text-slate-500">About 1 result (0.12 seconds)</p>

        <div className="rounded-2xl border border-slate-200 bg-[#F8F9FA] p-6 text-center space-y-2 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Result</p>
          <p className="text-4xl sm:text-5xl font-bold tracking-wider text-slate-900 font-mono-tabular break-all">
            {syncReveal?.numberData?.value || query}
          </p>
          {syncReveal?.numberData?.note && (
            <p className="text-xs text-slate-600 pt-1">{syncReveal.numberData.note}</p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
          <p className="text-xs text-slate-500">google.com/search</p>
          <p className="text-base font-medium text-[#1A0DAB]">{query} — Number Reference</p>
          <p className="text-xs text-slate-600">
            Exact sequence {query} ({syncReveal?.numberData?.digitsCount || query.length} characters) verified.
          </p>
        </div>
      </main>
    </div>
  );
}
