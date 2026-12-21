import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Cake,
  ChevronLeft,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  MoreVertical,
  Phone,
  Search,
  StickyNote,
  Video,
  X,
  Briefcase,
} from 'lucide-react';
import type {
  HypermnesiaConfig,
  HypermnesiaContact,
  HypermnesiaPublicState,
  HypermnesiaTheme,
} from '../server/hypermnesiaHub.ts';
import { detectDeviceBrowserThemeSync } from './ChromeSharedUI.tsx';
import {
  exitEdgeFullscreen,
  requestEdgeFullscreen,
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';
import { HypermnesiaSettings } from './HypermnesiaSettings.tsx';

interface HypermnesiaContactsAppProps {
  onBackToLauncher?: () => void;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function getInitials(name: string): string {
  const parts = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function resolveVisualTheme(theme: HypermnesiaTheme): 'ios' | 'android' | 'samsung' {
  if (theme !== 'auto') return theme;
  const detected = detectDeviceBrowserThemeSync();
  if (detected === 'safari') return 'ios';
  if (detected === 'samsung') return 'samsung';
  return 'android';
}

export function HypermnesiaContactsApp({ onBackToLauncher }: HypermnesiaContactsAppProps = {}) {
  const [contacts, setContacts] = useState<HypermnesiaContact[]>([]);
  const [config, setConfig] = useState<HypermnesiaConfig>({
    mode: 'hybrid',
    theme: 'auto',
    forceContactId: 'c12',
    forceTriggerTap: 2,
    peekVibration: 'strong',
    autoScrollTopOnSearch: true,
  });
  const [peekCount, setPeekCount] = useState(0);
  const [tapCount, setTapCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeContact, setActiveContact] = useState<HypermnesiaContact | null>(null);
  const [detailNotice, setDetailNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  const [controlsUnlocked, setControlsUnlocked] = useState(false);
  const controlsUnlockedRef = useRef(false);
  controlsUnlockedRef.current = controlsUnlocked;
  const unlockHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unlockStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const rowHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rowHoldTriggeredRef = useRef(false);

  const wsRef = useRef<WebSocket | null>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const letterRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const isFramed =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !controlsUnlocked && !menuOpen && !isFramed,
    historyKey: 'hmContactsLocked',
  });

  const syncRemoteLock = useCallback((locked: boolean) => {
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'hm:set_lock', locked }));
    }
    fetch('/api/hm/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked }),
    }).catch(() => {});
  }, []);

  const clearUnlockHold = useCallback(() => {
    unlockStartRef.current = null;
    if (unlockHoldTimerRef.current) {
      clearTimeout(unlockHoldTimerRef.current);
      unlockHoldTimerRef.current = null;
    }
  }, []);

  const unlockRoutine = useCallback(() => {
    clearUnlockHold();
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([22, 35, 22]);
    }
    setControlsUnlocked(true);
    exitEdgeFullscreen();
    syncRemoteLock(false);
  }, [clearUnlockHold, syncRemoteLock]);

  const relockRoutine = useCallback(() => {
    setControlsUnlocked(false);
    setMenuOpen(false);
    requestEdgeFullscreen();
    syncRemoteLock(true);
  }, [syncRemoteLock]);

  const { registerTap: registerUnlockTripleTap } = useTripleTapDetector(unlockRoutine);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Contacts';
    syncRemoteLock(true);
    return () => {
      document.title = prevTitle;
      clearUnlockHold();
      if (rowHoldTimerRef.current) clearTimeout(rowHoldTimerRef.current);
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [clearUnlockHold, syncRemoteLock]);

  useEffect(() => {
    const onWinMove = (ev: PointerEvent) => {
      const start = unlockStartRef.current;
      if (start && ev.pointerId === start.pointerId) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 16) {
          clearUnlockHold();
        }
      }
    };
    const onWinEnd = (ev: PointerEvent) => {
      if (unlockStartRef.current?.pointerId === ev.pointerId) {
        clearUnlockHold();
      }
    };
    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinEnd);
    window.addEventListener('pointercancel', onWinEnd);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinEnd);
      window.removeEventListener('pointercancel', onWinEnd);
    };
  }, [clearUnlockHold]);

  // Apply server state
  const applyState = useCallback((state: HypermnesiaPublicState) => {
    if (Array.isArray(state.contacts)) setContacts(state.contacts);
    if (state.config) setConfig(state.config);
    if (typeof state.peekCount === 'number') setPeekCount(state.peekCount);
    if (typeof state.tapCount === 'number') setTapCount(state.tapCount);
    setLoading(false);
  }, []);

  // Load initial state + WebSocket connection
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const loadInitial = async () => {
      try {
        const res = await fetch('/api/hm/state', { cache: 'no-store' });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as HypermnesiaPublicState;
          applyState(data);
        }
      } catch {
        setLoading(false);
      }
    };
    void loadInitial();

    const connect = () => {
      if (cancelled) return;
      const ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        ws.send(JSON.stringify({ type: 'hm:join', role: 'performer' }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as {
            type?: string;
            state?: HypermnesiaPublicState;
          };
          if (msg.type === 'hm:state' && msg.state) {
            applyState(msg.state);
          } else if (msg.type === 'hm:reset') {
            setActiveContact(null);
            setSearchQuery('');
            setTapCount(0);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        reconnectTimer = setTimeout(connect, 1500);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [applyState]);

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    if (config.autoScrollTopOnSearch && listScrollRef.current) {
      listScrollRef.current.scrollTop = 0;
    }
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'hm:search', query: val }));
      } else {
        fetch('/api/hm/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: val }),
        }).catch(() => {});
      }
    }, 90);
  };

  const handleSelectContact = async (tapped: HypermnesiaContact) => {
    if (rowHoldTriggeredRef.current) {
      rowHoldTriggeredRef.current = false;
      return;
    }

    const nextTap = tapCount + 1;
    const willForce =
      (config.mode === 'scroll_force' || config.mode === 'hybrid') &&
      nextTap >= config.forceTriggerTap;
    const localTarget =
      (willForce && contacts.find((c) => c.id === config.forceContactId)) || tapped;

    // Open immediately for zero latency (native Contacts feel)
    setActiveContact(localTarget);
    setDetailNotice(null);
    setTapCount(nextTap);

    try {
      const res = await fetch('/api/hm/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tappedContactId: tapped.id,
          searchQuery,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          contact?: HypermnesiaContact;
          state?: HypermnesiaPublicState;
        };
        if (data.state) applyState(data.state);
        if (data.contact) setActiveContact(data.contact);
      }
    } catch {
      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(
          JSON.stringify({
            type: 'hm:select',
            tappedContactId: tapped.id,
            searchQuery,
          })
        );
      }
    }
  };

  // Covert 2-second hold on any contact sets it as the new force target (subtle 1-tick vibration)
  const startRowHold = (contact: HypermnesiaContact) => {
    if (rowHoldTimerRef.current) clearTimeout(rowHoldTimerRef.current);
    rowHoldTriggeredRef.current = false;
    rowHoldTimerRef.current = setTimeout(() => {
      rowHoldTriggeredRef.current = true;
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([18]);
      }
      setConfig((prev) => ({ ...prev, forceContactId: contact.id }));
      fetch('/api/hm/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forceContactId: contact.id }),
      }).catch(() => {});
    }, 2000);
  };

  const cancelRowHold = () => {
    if (rowHoldTimerRef.current) {
      clearTimeout(rowHoldTimerRef.current);
      rowHoldTimerRef.current = null;
    }
  };

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return contacts;
    const digitsOnly = q.replace(/\D/g, '');
    return contacts.filter((c) => {
      if (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q) ||
        c.note.toLowerCase().includes(q)
      ) {
        return true;
      }
      if (digitsOnly.length >= 2 && c.phone.replace(/\D/g, '').includes(digitsOnly)) {
        return true;
      }
      return false;
    });
  }, [contacts, searchQuery]);

  const grouped = useMemo(() => {
    const map = new Map<string, HypermnesiaContact[]>();
    for (const c of filteredContacts) {
      const ch = (c.name[0] || '#').toUpperCase();
      const key = /[A-Z]/.test(ch) ? ch : '#';
      const arr = map.get(key) || [];
      arr.push(c);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredContacts]);

  const alphabet = useMemo(() => grouped.map(([letter]) => letter), [grouped]);

  const jumpToLetter = (letter: string) => {
    const el = letterRefs.current[letter];
    if (el) {
      el.scrollIntoView({ block: 'start', behavior: 'auto' });
    }
  };

  const visualTheme = resolveVisualTheme(config.theme);
  const accentText =
    visualTheme === 'samsung'
      ? 'text-[#0381FE]'
      : visualTheme === 'android'
      ? 'text-[#1A73E8]'
      : 'text-[#007AFF]';
  const accentBgSoft =
    visualTheme === 'samsung'
      ? 'bg-[#EAF3FF] text-[#0381FE]'
      : visualTheme === 'android'
      ? 'bg-[#E8F0FE] text-[#1A73E8]'
      : 'bg-[#F2F2F7] text-[#007AFF]';

  const handleHeaderUnlockPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (menuOpen) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-hm-unlocked-bar="true"]')) return;
    if (!controlsUnlockedRef.current) {
      enforceLockGesture(target);
      if (registerUnlockTripleTap(e.clientX, e.clientY)) return;
      clearUnlockHold();
      unlockStartRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
      unlockHoldTimerRef.current = setTimeout(() => {
        unlockRoutine();
      }, 5000);
    }
  };

  const updateConfig = useCallback((patch: Partial<HypermnesiaConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
    fetch('/api/hm/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: HypermnesiaPublicState | null) => {
        if (d) applyState(d);
      })
      .catch(() => {});
  }, [applyState]);

  const handleResetSession = () => {
    setTapCount(0);
    setSearchQuery('');
    setActiveContact(null);
    fetch('/api/hm/reset', { method: 'POST' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: HypermnesiaPublicState | null) => {
        if (d) applyState(d);
      })
      .catch(() => {});
  };

  // Show authentic contact card view when a contact is tapped
  if (activeContact) {
    return (
      <div
        onPointerDown={(e) => {
          if (!controlsUnlockedRef.current) enforceLockGesture(e.target);
        }}
        className={`min-h-[100dvh] flex flex-col select-none ${
          visualTheme === 'ios' ? 'bg-[#F2F2F7] text-[#1C1C1E]' : 'bg-white text-[#1F1F1F]'
        }`}
      >
        {controlsUnlocked && (
          <div
            data-hm-unlocked-bar="true"
            className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-2 flex items-center justify-between gap-2"
          >
            <button
              type="button"
              onClick={() => {
                exitEdgeFullscreen();
                syncRemoteLock(false);
                onBackToLauncher?.();
              }}
              className="min-h-[40px] px-3 rounded-full bg-slate-100 active:bg-slate-200 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>All Tricks</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={relockRoutine}
                className="min-h-[40px] px-3 rounded-full bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Hide Bar</span>
              </button>
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                aria-label="Hypermnesia settings"
                className="min-w-[40px] min-h-[40px] rounded-full bg-slate-100 flex items-center justify-center text-slate-700"
              >
                <MoreVertical className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Native Contact Header */}
        <header
          onPointerDown={handleHeaderUnlockPointerDown}
          className="px-3 pt-4 pb-2 flex items-center justify-between"
        >
          <button
            type="button"
            onClick={() => {
              setActiveContact(null);
              setDetailNotice(null);
            }}
            className={`min-h-[44px] px-2 inline-flex items-center gap-0.5 text-[16px] font-medium ${accentText}`}
          >
            <ChevronLeft className="w-5 h-5" />
            <span>Contacts</span>
          </button>

          <button
            type="button"
            onClick={() => setDetailNotice('Contact details are read-only in this view.')}
            className={`min-h-[44px] px-3 text-[15px] font-medium ${accentText}`}
          >
            Edit
          </button>
        </header>

        <div className="w-full max-w-2xl mx-auto px-5 pb-12 space-y-6 flex-1">
          {/* Avatar & Identity */}
          <div className="flex flex-col items-center text-center pt-2 space-y-3">
            <div
              className="w-24 h-24 rounded-full flex items-center justify-center text-white text-3xl font-semibold shadow-sm"
              style={{ backgroundColor: activeContact.avatarColor }}
            >
              {getInitials(activeContact.name)}
            </div>
            <div>
              <h1 className="text-[26px] font-semibold tracking-tight leading-tight text-slate-900">
                {activeContact.name}
              </h1>
              {activeContact.company && (
                <p className="text-sm text-slate-500 mt-0.5">{activeContact.company}</p>
              )}
            </div>
          </div>

          {/* Native Action Row */}
          <div className="grid grid-cols-4 gap-2.5">
            {[
              { id: 'message', label: 'Message', Icon: MessageSquare },
              { id: 'call', label: 'Call', Icon: Phone },
              { id: 'video', label: 'Video', Icon: Video },
              { id: 'mail', label: 'Mail', Icon: Mail },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === 'call' && activeContact.phone && activeContact.phone !== '—') {
                    setDetailNotice(`Mobile: ${activeContact.phone}`);
                  } else if (id === 'mail' && activeContact.email) {
                    setDetailNotice(`Email: ${activeContact.email}`);
                  } else {
                    setDetailNotice(`${label} is disabled during demo.`);
                  }
                }}
                className={`min-h-[64px] rounded-2xl flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform ${
                  visualTheme === 'ios' ? 'bg-white' : 'bg-[#F3F6FC]'
                }`}
              >
                <Icon className={`w-5 h-5 ${accentText}`} />
                <span className={`text-[11px] font-medium ${accentText}`}>{label}</span>
              </button>
            ))}
          </div>

          {detailNotice && (
            <p className="text-xs text-slate-600 text-center bg-slate-200/60 rounded-xl px-3 py-2 font-mono-tabular">
              {detailNotice}
            </p>
          )}

          {/* Contact Info Fields */}
          <div
            className={`rounded-2xl divide-y divide-slate-100 overflow-hidden ${
              visualTheme === 'ios' ? 'bg-white' : 'bg-[#F7F9FC]'
            }`}
          >
            <div className="px-4 py-3.5 flex items-start gap-3">
              <Phone className="w-4 h-4 text-slate-400 mt-1 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500">mobile</p>
                <p className={`text-[16px] font-medium font-mono-tabular select-text ${accentText}`}>
                  {activeContact.phone}
                </p>
              </div>
            </div>

            {activeContact.email && (
              <div className="px-4 py-3.5 flex items-start gap-3">
                <Mail className="w-4 h-4 text-slate-400 mt-1 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500">email</p>
                  <p className={`text-[15px] break-all select-text ${accentText}`}>
                    {activeContact.email}
                  </p>
                </div>
              </div>
            )}

            {activeContact.birthday && (
              <div className="px-4 py-3.5 flex items-start gap-3">
                <Cake className="w-4 h-4 text-slate-400 mt-1 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500">birthday</p>
                  <p className="text-[15px] text-slate-900 font-mono-tabular">
                    {activeContact.birthday}
                  </p>
                </div>
              </div>
            )}

            {activeContact.company && (
              <div className="px-4 py-3.5 flex items-start gap-3">
                <Briefcase className="w-4 h-4 text-slate-400 mt-1 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500">company</p>
                  <p className="text-[15px] text-slate-900">{activeContact.company}</p>
                </div>
              </div>
            )}

            {activeContact.city && (
              <div className="px-4 py-3.5 flex items-start gap-3">
                <MapPin className="w-4 h-4 text-slate-400 mt-1 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500">location</p>
                  <p className="text-[15px] text-slate-900">{activeContact.city}</p>
                </div>
              </div>
            )}

            {activeContact.note && (
              <div className="px-4 py-3.5 flex items-start gap-3">
                <StickyNote className="w-4 h-4 text-slate-400 mt-1 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500">notes</p>
                  <p className="text-[14px] text-slate-800 leading-relaxed">{activeContact.note}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onPointerDown={(e) => {
        if (!controlsUnlockedRef.current && !menuOpen) {
          enforceLockGesture(e.target);
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`h-[100dvh] flex flex-col select-none overflow-hidden ${
        visualTheme === 'ios' ? 'bg-white text-[#1C1C1E]' : 'bg-white text-[#1F1F1F]'
      }`}
    >
      {/* Unlocked Discreet Navigation Bar (ONLY visible after 5s hold or 3-tap on header) */}
      {controlsUnlocked && (
        <div
          data-hm-unlocked-bar="true"
          className="bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-2 flex items-center justify-between gap-2 shrink-0 z-40"
        >
          <button
            type="button"
            onClick={() => {
              exitEdgeFullscreen();
              syncRemoteLock(false);
              onBackToLauncher?.();
            }}
            className="min-h-[40px] px-3 rounded-full bg-slate-100 active:bg-slate-200 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleResetSession}
              className="min-h-[40px] px-3 rounded-full bg-slate-100 text-slate-800 text-xs font-medium"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={relockRoutine}
              className="min-h-[40px] px-3 rounded-full bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Hide Bar</span>
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Hypermnesia settings"
              className="min-w-[40px] min-h-[40px] rounded-full bg-slate-100 flex items-center justify-center text-slate-700 relative"
            >
              <MoreVertical className="w-4 h-4" />
              {peekCount > 0 && (
                <span className="w-2 h-2 rounded-full bg-emerald-500 absolute bottom-2 right-2" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Authentic Contacts Top Header (Hold 5s here to unlock controls) */}
      <header
        onPointerDown={handleHeaderUnlockPointerDown}
        className="w-full max-w-3xl mx-auto px-4 pt-5 pb-3 space-y-3 shrink-0 bg-white"
      >
        <div className="flex items-baseline justify-between">
          <h1
            className={`${
              visualTheme === 'ios' ? 'text-[30px] font-bold' : 'text-[26px] font-medium'
            } tracking-tight leading-none text-slate-900`}
          >
            Contacts
          </h1>
          <span className="text-xs text-slate-400 font-mono-tabular">
            {filteredContacts.length}
          </span>
        </div>

        <div
          className={`h-11 px-3.5 flex items-center gap-2.5 ${
            visualTheme === 'ios'
              ? 'rounded-xl bg-[#767680]/12'
              : 'rounded-full bg-[#EDF2FA]'
          }`}
        >
          <Search className="w-4 h-4 text-[#8E8E93] shrink-0" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search contacts or numbers"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="flex-1 bg-transparent text-[16px] text-slate-900 placeholder:text-[#8E8E93] focus:outline-none min-w-0 select-text"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => handleSearchChange('')}
              aria-label="Clear search"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#8E8E93]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Scrollable Contacts List + A-Z Quick Scrubber */}
      <div className="relative flex-1 min-h-0 w-full max-w-3xl mx-auto flex">
        <div
          ref={listScrollRef}
          className="flex-1 overflow-y-auto overscroll-contain px-4 pb-16 pr-8"
        >
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-400">Loading contacts…</div>
          ) : grouped.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-medium text-slate-700">No contacts found</p>
              <p className="text-xs text-slate-400">Try searching another name or digit</p>
            </div>
          ) : (
            grouped.map(([letter, items]) => (
              <div
                key={letter}
                ref={(el) => {
                  letterRefs.current[letter] = el;
                }}
              >
                <div
                  className={`sticky top-0 z-10 py-1 text-xs font-semibold ${
                    visualTheme === 'ios'
                      ? 'bg-white/95 text-[#8E8E93] border-b border-slate-100'
                      : 'bg-white/95 text-[#444746]'
                  }`}
                >
                  {letter}
                </div>

                <div className="divide-y divide-slate-100">
                  {items.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onPointerDown={() => startRowHold(c)}
                      onPointerUp={cancelRowHold}
                      onPointerLeave={cancelRowHold}
                      onPointerCancel={cancelRowHold}
                      onClick={() => void handleSelectContact(c)}
                      className="w-full min-h-[60px] py-2.5 flex items-center gap-3.5 text-left active:bg-slate-50 transition-colors"
                    >
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-semibold shrink-0"
                        style={{ backgroundColor: c.avatarColor }}
                      >
                        {getInitials(c.name)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[16px] font-medium text-slate-900 truncate leading-snug">
                          {c.name}
                        </p>
                        <p className="text-[13px] text-slate-500 font-mono-tabular truncate">
                          {c.phone}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Right A-Z Index Rail */}
        {alphabet.length > 1 && (
          <nav
            aria-label="Alphabet index"
            className="absolute right-1 top-2 bottom-4 w-6 flex flex-col items-center justify-center gap-0.5 select-none"
          >
            {alphabet.map((letter) => (
              <button
                key={letter}
                type="button"
                onClick={() => jumpToLetter(letter)}
                className={`w-6 min-h-[16px] text-[10px] font-semibold leading-none flex items-center justify-center rounded-full ${accentBgSoft.split(' ')[1]}`}
              >
                {letter}
              </button>
            ))}
          </nav>
        )}
      </div>

      {/* Hypermnesia Settings Modal (only when unlocked) */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Hypermnesia Settings</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {peekCount > 0
                    ? `${peekCount} Peek Screen connected (/p)`
                    : 'Open m01.in/p on your 2nd phone or watch for live peek'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <HypermnesiaSettings
              config={config}
              contacts={contacts}
              onUpdateConfig={updateConfig}
              onContactsChanged={(next) => applyState(next)}
              onResetSession={handleResetSession}
            />

            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
              >
                Done
              </button>
              <button
                type="button"
                onClick={relockRoutine}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" />
                <span>Lock &amp; Perform</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
