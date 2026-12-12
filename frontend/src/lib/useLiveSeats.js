import { useEffect, useRef, useState } from 'react';
import { BASE_URL } from '../api';

// Subscribes to the server's live seat feed (Server-Sent Events).
// Returns a map courseId -> { remainingSeats, enrolledCount, totalSeats, at } updated in real time.
export default function useLiveSeats() {
  const [seats, setSeats] = useState({});
  const [connected, setConnected] = useState(false);
  const esRef = useRef(null);
  useEffect(() => {
    if (typeof EventSource === 'undefined') return undefined;
    const es = new EventSource(`${BASE_URL}/courses/live`);
    esRef.current = es;
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.onmessage = (e) => {
      try {
        const c = JSON.parse(e.data);
        setSeats((s) => ({ ...s, [c.id]: { ...c, at: Date.now() } }));
      } catch { /* ignore malformed */ }
    };
    return () => es.close();
  }, []);
  return { seats, connected };
}
