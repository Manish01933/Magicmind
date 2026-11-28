import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  FlashlightHardwareCapability,
  FlashlightLiveState,
  RemoteActionType,
  RemoteFlashSessionState,
  RemoteSpectatorView,
} from '../types/remoteFlash.ts';

export type RemoteConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

function getWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function useRemoteFlashController(params: {
  sessionId: string | null;
  controlSecret: string | null;
}) {
  const { sessionId, controlSecret } = params;
  const [state, setState] = useState<RemoteFlashSessionState | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<RemoteConnectionStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!sessionId || !controlSecret) {
      setState(null);
      setConnectionStatus('idle');
      return;
    }

    let cancelled = false;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      setConnectionStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      const ws = new WebSocket(getWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        setErrorMessage(null);
        ws.send(
          JSON.stringify({
            type: 'remote:join',
            role: 'magician',
            sessionId,
            controlSecret,
          })
        );
      };

      ws.onmessage = (ev) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            state?: RemoteFlashSessionState;
            message?: string;
          };
          if (msg.type === 'remote:sync' && msg.state) {
            setState(msg.state);
            setConnectionStatus('connected');
          } else if (msg.type === 'remote:error') {
            setErrorMessage(msg.message || 'Remote session error.');
            setConnectionStatus('error');
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setConnectionStatus('reconnecting');
        attempt += 1;
        const delay = Math.min(6000, 700 * Math.pow(1.4, attempt));
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [sessionId, controlSecret]);

  const sendCommand = useCallback(
    async (command: string, payload: Record<string, unknown> = {}) => {
      if (!sessionId || !controlSecret) return;
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'remote:command', command, payload }));
        return;
      }
      // HTTP fallback when WebSocket is reconnecting
      try {
        const res = await fetch(`/api/remote-sessions/${encodeURIComponent(sessionId)}/command`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-control-secret': controlSecret,
          },
          body: JSON.stringify({ command, payload }),
        });
        if (res.ok) {
          const data = (await res.json()) as { state?: RemoteFlashSessionState };
          if (data.state) setState(data.state);
        }
      } catch {
        // offline - will reconcile on reconnect
      }
    },
    [sessionId, controlSecret]
  );

  return { state, connectionStatus, errorMessage, sendCommand };
}

export function useRemoteFlashSpectator(params: {
  sessionId: string | null;
  label?: string;
  torchCapability: FlashlightHardwareCapability;
}) {
  const { sessionId, label, torchCapability } = params;
  const [view, setView] = useState<RemoteSpectatorView | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<RemoteConnectionStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const deviceIdRef = useRef<string | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      setConnectionStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      const ws = new WebSocket(getWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        setErrorMessage(null);
        ws.send(
          JSON.stringify({
            type: 'remote:join',
            role: 'spectator',
            sessionId,
            deviceId: deviceIdRef.current || undefined,
            label: label || undefined,
            torchCapability,
          })
        );
      };

      ws.onmessage = (ev) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            deviceId?: string;
            view?: RemoteSpectatorView;
            message?: string;
          };
          if (msg.type === 'remote:spectator_view' && msg.view) {
            if (msg.deviceId) {
              deviceIdRef.current = msg.deviceId;
              setDeviceId(msg.deviceId);
            }
            setView(msg.view);
            setConnectionStatus('connected');
          } else if (msg.type === 'remote:error') {
            setErrorMessage(msg.message || 'Session unavailable.');
            setConnectionStatus('error');
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setConnectionStatus('reconnecting');
        attempt += 1;
        const delay = Math.min(6000, 700 * Math.pow(1.4, attempt));
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [sessionId, label, torchCapability]);

  const reportDeviceStatus = useCallback(
    (payload: {
      torchCapability?: FlashlightHardwareCapability;
      flashlightState?: FlashlightLiveState;
      screenState?: 'black' | 'flashing' | 'reveal' | 'standby';
      reducedFlashSafeMode?: boolean;
    }) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'remote:device_status', payload }));
      }
    },
    []
  );

  const reportTouchTrigger = useCallback((action: RemoteActionType = 'screen_flash_once') => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'remote:spectator_touch', action }));
    }
  }, []);

  return {
    view,
    deviceId,
    connectionStatus,
    errorMessage,
    reportDeviceStatus,
    reportTouchTrigger,
  };
}
