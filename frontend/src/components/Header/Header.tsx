import { memo } from 'react';
import { useConnectionStatus } from '../../hooks/useConnectionStatus';
import { useLastTickSecond } from '../../hooks/useLastTickSecond';
import { formatDate, formatTime } from '../../lib/format';
import { marketClient } from '../../lib/market';
import type { ConnectionStatus } from '../../lib/marketClient';
import { LogoIcon, RefreshIcon } from '../icons/Icons';
import './Header.css';

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  live: 'Live',
  connecting: 'Connecting',
  offline: 'Offline',
};

/**
 * The dark title bar.
 *
 * It is split into three tiny components on purpose. Each one subscribes to
 * its own piece of changing data, so when the clock advances only
 * <LastUpdated> re-renders, and when the connection drops only
 * <ConnectionStatusBadge> and <RefreshButton> do. <Header> itself takes no
 * props and is wrapped in `memo`, so it renders once and never again.
 */
export const Header = memo(function Header() {
  return (
    <header className="mw-header">
      <div className="mw-header__brand">
        <LogoIcon className="mw-header__logo" />
        <h1 className="mw-header__title">Market Watch</h1>
      </div>
      <div className="mw-header__meta">
        <ConnectionStatusBadge />
        <LastUpdated />
        <RefreshButton />
      </div>
    </header>
  );
});

function ConnectionStatusBadge() {
  const status = useConnectionStatus();
  return (
    // role="status" makes screen readers announce a change such as "Offline".
    <div className="mw-status" data-status={status} role="status">
      <span className="mw-status__dot" />
      <span>{STATUS_LABEL[status]}</span>
    </div>
  );
}

function LastUpdated() {
  const tickAt = useLastTickSecond();
  if (tickAt === undefined) return null;
  return (
    <>
      <span className="mw-header__divider" />
      <time className="mw-clock" dateTime={new Date(tickAt).toISOString()}>
        <span className="mw-clock__date">{formatDate(tickAt)}</span>
        <span>{formatTime(tickAt)}</span>
      </time>
    </>
  );
}

function RefreshButton() {
  const status = useConnectionStatus();
  return (
    <button
      type="button"
      className="mw-header__refresh"
      data-busy={status === 'connecting'}
      onClick={() => marketClient.reconnect()}
      aria-label="Refresh data"
      title="Reconnect and reload all prices"
    >
      <RefreshIcon />
    </button>
  );
}
