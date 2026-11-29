import { useEffect, useState } from 'react';
import { useConnectionStatus } from '../../hooks/useConnectionStatus';
import './ConnectionNotice.css';

/** A drop shorter than this is not worth mentioning: it usually heals itself. */
const GRACE_PERIOD_MS = 2000;

/**
 * A slim banner that appears when the live connection has been down for a
 * couple of seconds, and disappears as soon as it is back.
 *
 * The effect depends on the boolean `isLive`, not on the raw status. While
 * the client retries, the status flips between "offline" and "connecting";
 * depending on that would restart the timer on every flip and the banner
 * might never show.
 */
export function ConnectionNotice() {
  const isLive = useConnectionStatus() === 'live';
  const [overdue, setOverdue] = useState(false);

  useEffect(() => {
    if (isLive) return;
    const timer = setTimeout(() => setOverdue(true), GRACE_PERIOD_MS);
    // Runs when the connection comes back (or on unmount): cancel the timer
    // and clear the flag, so the next drop starts from scratch.
    return () => {
      clearTimeout(timer);
      setOverdue(false);
    };
  }, [isLive]);

  if (isLive || !overdue) return null;

  return (
    <div className="mw-notice" role="status">
      <strong>Can’t reach the market data server.</strong>
      <span>Prices shown may be out of date. Retrying automatically…</span>
    </div>
  );
}
