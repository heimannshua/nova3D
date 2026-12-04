'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useCallback, useEffect, useMemo, useState, type ReactNode} from 'react';
import {signOut} from '@/app/account/actions';
import {readNotificationHistoryAction} from '@/app/notifications/actions';
import {NotificationHistoryPanel, type NotificationHistoryPanelLabels} from '@/components/notifications/notification-history-panel';
import {useI18n} from '@/lib/i18n/react';
import type {NotificationHistoryResult, RegisteredNotificationKind} from '@/lib/notifications/history-reader-contract';
import {useSessionAction} from '../use-session-action';
import {useAnnounce} from '../ui/announcer';
import {Button} from '../ui/button';
import {Icon, type IconName} from '../ui/icon';
import {Popover} from '../ui/popover';
import {PreferenceSaveNotice} from '../ui/preference-notice';
import {mainContentId} from '../ui/skip-link';
import {Notice} from '../ui/states';
import {LtrToken} from '../ui/text-span';
import {Brand} from './brand';
import {CreateDialog, type Intake} from './create-dialog';
import {isChromeless, isCurrent, parentRoute} from './routes';
import {ShellProvider} from './shell-context';

const links = [
  {href: '/', label: 'nav.home', icon: 'grid'},
  {href: '/projects', label: 'nav.projects', icon: 'folder'},
  {href: '/progress', label: 'nav.progress', icon: 'activity'},
] as const satisfies readonly {href: string; label: 'nav.home' | 'nav.projects' | 'nav.progress'; icon: IconName}[];

function NavLink({href, label, icon, pathname}: {href: string; label: string; icon: IconName; pathname: string}) {
  const current = isCurrent(pathname, href);
  return (
    <Link href={href} className={`nav-item${current ? ' active' : ''}`} aria-current={current ? 'page' : undefined}>
      <Icon name={icon}/>
      <span>{label}</span>
    </Link>
  );
}

function BackLink({pathname}: {pathname: string}) {
  const {t} = useI18n();
  const parent = parentRoute(pathname);
  if (!parent) return null;
  // The visible word is short so it fits a phone. The accessible name says where it goes when that is Home,
  // and is the plain word for any deeper page, so it never names a place it does not lead to.
  return (
    <Link href={parent} className="back-link" aria-label={parent === '/' ? t('nav.backToHome') : t('nav.back')}>
      <Icon name="back"/>
      <span>{t('nav.back')}</span>
    </Link>
  );
}

const notificationHistoryPageLimit = 20;

const notificationTimestampPattern = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?([Zz]|([+-])(\d{2}):(\d{2}))$/;

/** Format a persisted RFC 3339 timestamp, falling back instead of exposing malformed input. */
export function formatNotificationTime(createdAt: string | null | undefined, locale: string, fallback: string): string {
  if (typeof createdAt !== 'string') return fallback;

  const match = notificationTimestampPattern.exec(createdAt);
  if (!match) return fallback;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const offsetHour = Number(match[10] ?? 0);
  const offsetMinute = Number(match[11] ?? 0);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  if (
    month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1] ||
    hour > 23 || minute > 59 || second > 59 ||
    offsetHour > 23 || offsetMinute > 59
  ) return fallback;

  // Match the notification panel's profile: leap-second spellings (second 60) use the fallback.
  // Normalize RFC 3339's case-insensitive separators for Date.parse, which expects uppercase T/Z.
  // Date.parse only preserves millisecond precision; RFC 3339 permits longer fractions.
  const parseableTimestamp = createdAt.replace('t', 'T').replace(/[z]$/i, 'Z').replace(/(\.\d{3})\d+(?=(?:Z|[+-]\d{2}:\d{2})$)/, '$1');
  const instant = Date.parse(parseableTimestamp);
  if (!Number.isFinite(instant)) return fallback;

  try {
    return new Intl.DateTimeFormat(locale, {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'}).format(instant);
  } catch {
    return fallback;
  }
}

/** Load the first bounded page; recipient identity is always resolved by the server action. */
export function requestNotificationHistoryFirstPage() {
  return readNotificationHistoryAction({limit: notificationHistoryPageLimit});
}

type NotificationsMenuProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  result: NotificationHistoryResult | null;
  pending: boolean;
  onLoad: () => void;
  onRetry: () => void;
  labels: NotificationHistoryPanelLabels & {loading: string; retryButton: string};
};

/** The menu is presentational; loading and the first-page action remain owned by Shell. */
export function NotificationsMenu({open, onOpenChange, result, pending, onLoad, onRetry, labels}: NotificationsMenuProps) {
  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen && !open) onLoad();
    onOpenChange(nextOpen);
  };

  const content = pending || result === null ? (
    <p role="status" aria-live="polite">{labels.loading}</p>
  ) : result.status === 'retry' ? (
    <>
      <p role="status">{labels.retry}</p>
      <Button variant="secondary" type="button" onClick={onRetry}>{labels.retryButton}</Button>
    </>
  ) : (
    <NotificationHistoryPanel result={result} labels={labels}/>
  );

  return (
    <Popover
      icon="bell"
      label={labels.title}
      panelLabel={labels.title}
      open={open}
      onOpenChange={handleOpenChange}
    >
      {content}
    </Popover>
  );
}

/**
 * The Account panel: the verified Google address the person signed in with (the layout read it from the verified access; nothing
 * here is a name or a sample), and sign-out. It is mounted only while the menu is open, so what a failed sign-out said is gone when
 * the menu closes and reopens. Signing out revokes the session's grant first; if that cannot be recorded the
 * session is kept and the person is told, so they can try again; a sign-out that worked leaves the page for
 * sign-in. The pending state and the failure are announced through the page's one live region.
 */
function AccountPanel({address}: {address: string | null}) {
  const {t, locale} = useI18n();
  const announce = useAnnounce();
  const {state, formAction, pending, onSubmit} = useSessionAction(signOut);

  useEffect(() => {
    if (pending) announce(t('account.signingOut'), locale);
  }, [pending, announce, t, locale]);
  useEffect(() => {
    if (state.outcome === 'unavailable') announce(t('account.signOutFailed'), locale);
  }, [state, announce, t, locale]);

  return (
    <>
      <div className="account-card">
        <span className="avatar" aria-hidden="true">{address ? [...address][0]?.toUpperCase() : <Icon name="person" size={16}/>}</span>
        <div className="account-identity">
          <strong>{address ? <LtrToken>{address}</LtrToken> : t('account.signedIn')}</strong>
          <small>{t('account.signedInWith')}</small>
        </div>
      </div>
      <p className="popover-note">{t('account.note')}</p>
      {!pending && state.outcome === 'unavailable' ? <Notice tone="danger">{t('account.signOutFailed')}</Notice> : null}
      <form action={formAction} onSubmit={onSubmit} className="account-signout">
        <Button variant="secondary" type="submit" aria-disabled={pending ? true : undefined}>
          {pending ? t('account.signingOut') : t('account.signOut')}
        </Button>
      </form>
    </>
  );
}

function AccountMenu({open, onOpenChange, address}: {open: boolean; onOpenChange: (open: boolean) => void; address: string | null}) {
  const {t} = useI18n();
  return (
    <Popover
      icon="person"
      label={t('nav.account')}
      panelLabel={t('account.title')}
      open={open}
      onOpenChange={onOpenChange}
      triggerClassName="account-trigger"
    >
      <AccountPanel address={address}/>
    </Popover>
  );
}

/**
 * The global shell (G-01): Home, Notifications, Settings, Account and contextual Back, with My Projects,
 * Create and In Progress as the primary navigation. One nav element is a sidebar on a computer and a
 * bar along the bottom on a phone, so there is a single landmark and a single tab order.
 * The sign-in page renders without it.
 *
 * `accountAddress` is the verified Google address of the Account the request belongs to (the layout reads it from the verified
 * access), or null when there is none to show. pathname and the initial* flags exist so tests can render any state without a browser.
 */
export function Shell({children, accountAddress = null, pathname: pathnameOverride, initialCreateOpen = false, initialNoticeOpen = false, initialAccountOpen = false}: {
  children: ReactNode;
  accountAddress?: string | null;
  pathname?: string;
  initialCreateOpen?: boolean;
  initialNoticeOpen?: boolean;
  initialAccountOpen?: boolean;
}) {
  const {t, locale} = useI18n();
  const routePathname = usePathname();
  const pathname = pathnameOverride ?? routePathname ?? '/';
  // The Create dialog: closed (null), or open with a choice made already (Upload picture, when asked for) or none.
  const [create, setCreate] = useState<{choice: Intake | null} | null>(initialCreateOpen ? {choice: null} : null);
  const [noticeOpen, setNoticeOpen] = useState(initialNoticeOpen);
  const [notificationHistory, setNotificationHistory] = useState<NotificationHistoryResult | null>(null);
  const [notificationHistoryPending, setNotificationHistoryPending] = useState(false);
  const [accountOpen, setAccountOpen] = useState(initialAccountOpen);
  const [lastPathname, setLastPathname] = useState(pathname);
  const actions = useMemo(() => ({openCreate: () => setCreate({choice: null}), openCreatePicture: () => setCreate({choice: 'image'})}), []);
  const loadNotificationHistory = useCallback(async () => {
    setNotificationHistoryPending(true);
    try {
      setNotificationHistory(await requestNotificationHistoryFirstPage());
    } catch {
      setNotificationHistory({status: 'retry'});
    } finally {
      setNotificationHistoryPending(false);
    }
  }, []);
  const changeNoticeOpen = useCallback((open: boolean) => {
    setNoticeOpen(open);
  }, []);

  useEffect(() => {
    if (initialNoticeOpen) void loadNotificationHistory();
  }, [initialNoticeOpen, loadNotificationHistory]);

  // Menus and the Create dialog belong to the page they were opened on, so any change of path closes them:
  // a link, Back or Forward, or the address bar.
  if (lastPathname !== pathname) {
    setLastPathname(pathname);
    setCreate(null);
    setNoticeOpen(false);
    setAccountOpen(false);
  }

  // The sign-in, registration and step-up screens have no shell, but a visitor who holds a session can still change
  // a language or a theme on the first of them, and a save that fails there must say so too.
  if (isChromeless(pathname)) {
    return (
      <>
        <PreferenceSaveNotice/>
        {children}
      </>
    );
  }

  return (
    <ShellProvider value={actions}>
      <div className="app-shell">
        <aside className="sidebar" aria-label={t('nav.workspace')}>
          <Brand className="sidebar-brand"/>
          <p className="sidebar-label">{t('nav.workspace')}</p>
          <nav className="main-nav" aria-label={t('a11y.mainNavigation')}>
            <ul>
              <li><NavLink href={links[0].href} label={t(links[0].label)} icon={links[0].icon} pathname={pathname}/></li>
              <li><NavLink href={links[1].href} label={t(links[1].label)} icon={links[1].icon} pathname={pathname}/></li>
              <li>
                <button type="button" className="nav-item nav-create" onClick={actions.openCreate}>
                  <Icon name="plus"/>
                  <span>{t('nav.create')}</span>
                </button>
              </li>
              <li><NavLink href={links[2].href} label={t(links[2].label)} icon={links[2].icon} pathname={pathname}/></li>
            </ul>
          </nav>
          <div className="sidebar-bottom">
            <Link href="/settings#guidance" className="help-link">
              <Icon name="help" size={16}/>
              <span>{t('nav.help')}</span>
            </Link>
            <p className="sidebar-meta">{t('nav.footer')}</p>
          </div>
        </aside>
        <div className="main-column">
          <header>
            <div className="topbar">
              <div className="topbar-start">
                <BackLink pathname={pathname}/>
                <Brand className="topbar-brand"/>
              </div>
              <div className="topbar-end">
                <NotificationsMenu
                  open={noticeOpen}
                  onOpenChange={changeNoticeOpen}
                  result={notificationHistory}
                  pending={notificationHistoryPending}
                  onLoad={() => void loadNotificationHistory()}
                  onRetry={() => void loadNotificationHistory()}
                  labels={{
                    title: t('notifications.title'),
                    entries: t('notifications.entries'),
                    empty: t('notifications.empty'),
                    unavailable: t('notifications.unavailable'),
                    loading: t('notifications.loading'),
                    retry: t('notifications.retryMessage'),
                    retryButton: t('notifications.retry'),
                    read: t('notifications.read'),
                    unread: t('notifications.unread'),
                    kind: (kind: RegisteredNotificationKind) => t(kind === 'job.completed' ? 'notifications.kind.completed' : 'notifications.kind.failed'),
                    time: (createdAt: string) => formatNotificationTime(createdAt, locale, t('notifications.time.earlier')),
                  }}
                />
                <Link href="/settings" className="icon-btn" aria-label={t('nav.settings')} aria-current={isCurrent(pathname, '/settings') ? 'page' : undefined}>
                  <Icon name="settings"/>
                </Link>
                <AccountMenu open={accountOpen} onOpenChange={setAccountOpen} address={accountAddress}/>
              </div>
            </div>
          </header>
          <main id={mainContentId} tabIndex={-1}>
            <PreferenceSaveNotice/>
            {children}
          </main>
        </div>
        {create ? <CreateDialog initialChoice={create.choice} onClose={() => setCreate(null)}/> : null}
      </div>
    </ShellProvider>
  );
}
