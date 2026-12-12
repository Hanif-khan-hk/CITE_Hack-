import { useEffect, useState } from 'react';
import api, { BASE_URL } from '../api';

// Live seat counts: map courseId -> { remainingSeats, enrolledCount, totalSeats, at }.
// ONE shared connection per browser tab, however many components use the hook (header ticker +
// registration page used to open two; browsers allow only ~6 connections per server).
// 1) Tries the Server-Sent Events stream (instant updates on a long-running server).
// 2) If it does not connect within 4 s or drops (e.g. Vercel serverless cannot stream), falls back to
//    polling GET /courses/seats every 4 s. Polling pauses while the tab is hidden to spare the server.
// `at` changes only when a course's count actually changes, so the UI can flash just those seats.
const POLL_MS = 4000;

let state = { seats: {}, connected: false, mode: 'connecting' };
const subs = new Set();
let stopLive = null;
const set = (patch) => { state = { ...state, ...patch }; subs.forEach((fn) => fn(state)); };

function startLive() {
  let es = null; let timer = null; let fallback = null; let stopped = false; let first = true;

  const apply = (list) => {
    const next = { ...state.seats };
    for (const c of list) {
      const old = state.seats[c.id];
      const changed = !old || old.remainingSeats !== c.remainingSeats || old.totalSeats !== c.totalSeats;
      next[c.id] = { ...c, at: changed && !first ? Date.now() : old?.at ?? 0 };
    }
    first = false;
    set({ seats: next });
  };

  const poll = async () => {
    if (stopped) return;
    if (!document.hidden) {
      try {
        const { data } = await api.get('/courses/seats');
        apply(data.items);
        set({ connected: true, mode: 'polling' });
      } catch { set({ connected: false, mode: 'offline' }); }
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
    es.onopen = () => { clearTimeout(fallback); set({ connected: true, mode: 'stream' }); };
    es.onerror = () => { set({ connected: false }); startPolling(); };
    es.onmessage = (e) => {
      try {
        const c = JSON.parse(e.data);
        set({ seats: { ...state.seats, [c.id]: { ...c, at: Date.now() } } });
      } catch { /* ignore malformed */ }
    };
    fallback = setTimeout(startPolling, 4000);
  } else {
    startPolling();
  }
  // Stream mode only pushes changes: load the current counts once so the UI starts correct
  api.get('/courses/seats').then(({ data }) => apply(data.items)).catch(() => {});

  return () => { stopped = true; clearTimeout(timer); clearTimeout(fallback); if (es) es.close(); };
}

export default function useLiveSeats() {
  const [s, setS] = useState(state);
  useEffect(() => {
    subs.add(setS);
    setS(state);
    if (!stopLive) stopLive = startLive();
    return () => {
      subs.delete(setS);
      if (!subs.size && stopLive) { stopLive(); stopLive = null; state = { ...state, connected: false, mode: 'connecting' }; }
    };
  }, []);
  return s;
}
