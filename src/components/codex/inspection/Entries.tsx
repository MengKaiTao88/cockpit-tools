import { useRef } from 'react';
import i18n from 'i18next';
import { ListChecks, Play, Plus, ScanLine, UserPlus } from 'lucide-react';
import './inspection.css';

export function AddMenu({ title, add, jobs }: { title: string; add: () => void; jobs: () => void }) {
  const jobsTitle = i18n.t('codex.inspection.jobs', '登录任务') || '登录任务';
  const menu = useRef<HTMLDivElement>(null);
  // Older WebViews must still be able to open the original add-account dialog.
  if (typeof HTMLElement.prototype.showPopover !== 'function' || typeof HTMLElement.prototype.hidePopover !== 'function') {
    return <button data-guide-add type="button" className="btn btn-primary icon-only"
      title={title} aria-label={title} onClick={add}><Plus size={14} /></button>;
  }
  const choose = (action: () => void) => {
    menu.current?.hidePopover();
    menu.current?.previousElementSibling?.matches('button') && (menu.current.previousElementSibling as HTMLElement).focus({ preventScroll: true });
    action();
  };
  return <>
    <button data-guide-add type="button" className="btn btn-primary icon-only"
      title={title + ' / ' + jobsTitle} aria-label={title + ' / ' + jobsTitle} popoverTarget="codex-add-options"
      onClick={event => {
        if (!menu.current) return;
        const rect = event.currentTarget.getBoundingClientRect();
        menu.current.style.left = Math.max(6, rect.right - 168) + 'px';
        menu.current.style.top = Math.min(window.innerHeight - 112, rect.bottom + 6) + 'px';
      }}>
      <Plus size={14} />
    </button>
    <div id="codex-add-options" ref={menu} popover="auto" className="inspection-menu">
      <button type="button" onClick={() => choose(add)}><UserPlus size={15} />{title}</button>
      <button type="button" onClick={() => choose(jobs)}><ListChecks size={15} />{jobsTitle}</button>
    </div>
  </>;
}

export function InspectionActions({ open, toggle, measure, title }: {
  open: boolean; toggle: () => void; measure: () => void; title: string;
}) {
  const inspectionTitle = i18n.t('codex.inspection.title', '自动巡检') || '自动巡检';
  return <>
    <button type="button" className="btn btn-secondary" onClick={measure}>
      <Play size={14} /><span>{title}</span>
    </button>
    <button type="button" aria-expanded={open} aria-controls="codex-inspection"
      className="btn btn-secondary inspection-trigger" onClick={toggle} title={inspectionTitle}>
      <ScanLine size={15} /><span>{inspectionTitle}</span>
    </button>
  </>;
}
