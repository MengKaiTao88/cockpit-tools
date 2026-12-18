import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { labelText } from './labels';

export function Drawer({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog
      className="inspection-panel inspection-drawer"
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (
          event.target === event.currentTarget &&
          event.clientX < event.currentTarget.getBoundingClientRect().left
        )
          close();
      }}
    >
      <header className="inspection-line">
        <h3>{title}</h3>
        <button type="button" aria-label={labelText('dismiss', '关闭抽屉')} onClick={close}>
          <X size={17} />
        </button>
      </header>
      {children}
    </dialog>,
    document.body,
  );
}
