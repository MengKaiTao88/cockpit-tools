import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { PlatformOverviewTabsHeader, PlatformOverviewTab } from './platform/PlatformOverviewTabsHeader';
import { CODEX_SUITE_ENSURE_MOUNTED_EVENT } from '../utils/codexAddAccountRequest';

import { Brain, ListChecks, RefreshCw } from 'lucide-react';
import { isInspectionTab, withInspectionTabs, type View } from './codex/inspection/inspection';
import { labelText } from './codex/inspection/labels';

export type CodexTab = PlatformOverviewTab | View;

interface CodexOverviewTabsHeaderProps {
  pageRegistry?: { id: CodexTab; label: string; icon: ReactNode }[];
  active: CodexTab;
  onTabChange?: (tab: CodexTab) => void;
  tabs?: CodexTab[];
  tabPlacement?: Partial<Record<CodexTab, 'top' | 'more'>>;
}

export function CodexOverviewTabsHeader({
  active,
  onTabChange,
  tabs,
  tabPlacement,
  pageRegistry,
}: CodexOverviewTabsHeaderProps) {
  useEffect(() => {
    if (!onTabChange) return;
    const showSharedAccountModal = () => onTabChange('overview');
    window.addEventListener(CODEX_SUITE_ENSURE_MOUNTED_EVENT, showSharedAccountModal);
    return () => {
      window.removeEventListener(CODEX_SUITE_ENSURE_MOUNTED_EVENT, showSharedAccountModal);
    };
  }, [onTabChange]);

  // The compact header still exposes all native destinations in More.
  // This is a temporary view of the layout and is never persisted.
  const first = useRef<SVGSVGElement>(null);
  const [compact, setCompact] = useState(false);
  const registered = !!pageRegistry && !!tabs;
  useLayoutEffect(() => {
    const nav = first.current?.closest('.codex-page-navigation');
    if (!nav || typeof ResizeObserver === 'undefined') return;
    const sync = () => setCompact(nav.clientWidth > 0 && nav.clientWidth <= 495);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [registered]);

  const placement =
    compact && isInspectionTab(active) && tabs
      ? Object.fromEntries(tabs.filter((id) => !isInspectionTab(id)).map((id) => [id, 'more' as const]))
      : tabPlacement;
  const pages: typeof pageRegistry = pageRegistry && [
    ...pageRegistry,
    {
      id: 'quality',
      label: labelText('quality', '智力巡检'),
      icon: <Brain ref={first} className="tab-icon ci-nav-start" />,
    },
    {
      id: 'auth',
      label: labelText('recovery', '掉线恢复'),
      icon: <RefreshCw className="tab-icon ci-nav-extra" />,
    },
    {
      id: 'jobs',
      label: labelText('jobs', '登录任务'),
      icon: <ListChecks className="tab-icon ci-nav-extra" />,
    },
  ];
  return (
    <PlatformOverviewTabsHeader<CodexTab>
      pageRegistry={pages}
      platform="codex"
      active={active}
      onTabChange={onTabChange}
      tabs={pages && tabs ? withInspectionTabs(tabs, tabPlacement ?? {}) : tabs}
      tabPlacement={placement}
    />
  );
}
