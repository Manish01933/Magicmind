import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActiveSessionState, SpectatorSessionView } from '../types/magic.ts';

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function useControllerRealtime(params: {
  role: 'magician' | 'accomplice';
  sessionCode: string | null;
  secret: string | null;
  onEventAlert?: (summary: string) => void;
}) {
  const { role, sessionCode, secret, onEventAlert } = params;
  const [sessionState, setSessionState] = useState<ActiveSessionState | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const lastEventIdRef = useRef<string | null>(null);
  const onEventAlertRef = useRef(onEventAlert);
  onEventAlertRef.current = onEventAlert;

  useEffect(() => {
    if (!sessionCode || !secret) {
      setSessionState(null);
      setConnectionStatus('idle');
      setErrorMessage(null);
      return;
    }

    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      setConnectionStatus(reconnectAttemptsRef.current === 0 ? 'connecting' : 'reconnecting');
      const ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        reconnectAttemptsRef.current = 0;
        setConnectionStatus('connected');
        setErrorMessage(null);
        ws.send(
          JSON.stringify({
            type: 'join',
            role,
            sessionCode,
            ...(role === 'magician' ? { controlSecret: secret } : { accompliceKey: secret }),
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string) as {
            type: string;
            state?: ActiveSessionState;
            message?: string;
          };
          if (data.type === 'session:sync' && data.state) {
            setSessionState(data.state);
            const newest = data.state.events[0];
            if (newest && newest.id !== lastEventIdRef.current) {
              const prev = lastEventIdRef.current;
              lastEventIdRef.current = newest.id;
              if (prev && newest.source === 'spectator' && onEventAlertRef.current) {
                onEventAlertRef.current(newest.summary);
              }
            }
          } else if (data.type === 'error' && data.message) {
            setErrorMessage(data.message);
            setConnectionStatus('error');
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        wsRef.current = null;
        reconnectAttemptsRef.current += 1;
        const delay = Math.min(8000, 600 * Math.pow(1.6, reconnectAttemptsRef.current));
        setConnectionStatus('reconnecting');
        reconnectTimerRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [role, sessionCode, secret]);

  const sendCommand = useCallback(
    async (command: string, payload: Record<string, unknown> = {}) => {
      if (!sessionCode || !secret) return;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'controller:command',
            command,
            payload,
          })
        );
        return;
      }
      // Graceful HTTP fallback if socket is briefly reconnecting
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (role === 'magician') headers['X-Control-Secret'] = secret;
        else headers['X-Accomplice-Key'] = secret;
        const res = await fetch(`/api/sessions/${encodeURIComponent(sessionCode)}/control`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ command, payload }),
        });
        if (res.ok) {
          const data = (await res.json()) as { state?: ActiveSessionState };
          if (data.state) setSessionState(data.state);
        }
      } catch {
        // retry via websocket reconnect
      }
    },
    [role, sessionCode, secret]
  );

  return {
    sessionState,
    setSessionState,
    connectionStatus,
    errorMessage,
    sendCommand,
  };
}

export function useSpectatorRealtime(params: {
  sessionCode: string;
  spectatorLabel?: string;
}) {
  const { sessionCode, spectatorLabel } = params;
  const [view, setView] = useState<SpectatorSessionView | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const spectatorIdRef = useRef<string | undefined>(undefined);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptsRef = useRef(0);

  useEffect(() => {
    if (!sessionCode) return;
    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      setConnectionStatus(attemptsRef.current === 0 ? 'connecting' : 'reconnecting');
      const ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        attemptsRef.current = 0;
        setConnectionStatus('connected');
        setErrorMessage(null);
        ws.send(
          JSON.stringify({
            type: 'join',
            role: 'spectator',
            sessionCode,
            spectatorId: spectatorIdRef.current,
            label: spectatorLabel,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string) as {
            type: string;
            view?: SpectatorSessionView;
            message?: string;
          };
          if (data.type === 'spectator:sync' && data.view) {
            spectatorIdRef.current = data.view.spectatorId;
            setView(data.view);
            setErrorMessage(null);
          } else if (data.type === 'error' && data.message) {
            setErrorMessage(data.message);
            setConnectionStatus('error');
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        wsRef.current = null;
        attemptsRef.current += 1;
        const delay = Math.min(8000, 600 * Math.pow(1.6, attemptsRef.current));
        setConnectionStatus('reconnecting');
        reconnectTimerRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [sessionCode, spectatorLabel]);

  const sendAction = useCallback((action: string, payload: Record<string, unknown> = {}) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'spectator:action',
          action,
          payload,
        })
      );
    }
  }, []);

  return {
    view,
    connectionStatus,
    errorMessage,
    sendAction,
  };
}
