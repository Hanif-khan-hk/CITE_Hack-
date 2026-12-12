import { useEffect, useState } from 'react';
import api, { BASE_URL } from '../api';

// Live seat counts: map courseId -> { remainingSeats, enrolledCount, totalSeats, at }.
// 1) Tries the Server-Sent Events stream (instant updates on a long-running server).
// 2) If it does not connect within 4 s or drops (e.g. Vercel serverless cannot stream), falls back to
//    polling GET /courses/seats every 4 s. Polling pauses while the tab is hidden to spare the server.
// `at` changes only when a course's count actually changes, so the UI can flash just those seats.
const POLL_MS = 4000;

export default function useLiveSeats() {
  const [seats, setSeats] = useState({});
  const [connected, setConnected] = useState(false);
  const [mode, setMode] = useState('connecting'); // 'stream' | 'polling' | 'offline'

  useEffect(() => {
    let es = null; let timer = null; let fallback = null; let stopped = false; let first = true;

    const apply = (list) => setSeats((prev) => {
      const next = { ...prev };
      for (const c of list) {
        const old = prev[c.id];
        const changed = !old || old.remainingSeats !== c.remainingSeats || old.totalSeats !== c.totalSeats;
        next[c.id] = { ...c, at: changed && !first ? Date.now() : old?.at ?? 0 };
      }
      first = false;
      return next;
    });

    const poll = async () => {
      if (stopped) return;
      if (!document.hidden) {
        try {
          const { data } = await api.get('/courses/seats');
          apply(data.items);
          setConnected(true); setMode('polling');
        } catch { setConnected(false); setMode('offline'); }
      }
      timer = setTimeout(poll, POLL_MS);
    };
    const startPolling = () => {
      if (stopped || timer) return;
      if (es) { es.close(); es = null; }
      poll();
    };

    if (typeof EventSource !== 'undefined') {
      es = new EventSource(`${BASE_URL}/courses/live`);
      es.onopen = () => { clearTimeout(fallback); setConnected(true); setMode('stream'); };
      es.onerror = () => { setConnected(false); startPolling(); };
      es.onmessage = (e) => {
        try {
          const c = JSON.parse(e.data);
          setSeats((s) => ({ ...s, [c.id]: { ...c, at: Date.now() } }));
        } catch { /* ignore malformed */ }
      };
      fallback = setTimeout(startPolling, 4000);
    } else {
      startPolling();
    }
    // Stream mode only pushes changes: load the current counts once so the UI starts correct
    api.get('/courses/seats').then(({ data }) => apply(data.items)).catch(() => {});

    return () => { stopped = true; clearTimeout(timer); clearTimeout(fallback); if (es) es.close(); };
  }, []);

  return { seats, connected, mode };
}
