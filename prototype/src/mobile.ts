import { useEffect } from 'react';

// 自动增高的长文本框可能比整个屏幕高。用相同的排版测量光标所在行。
export function revealCaret(field: HTMLTextAreaElement | HTMLInputElement) {
  const scroller = field.closest<HTMLElement>('.sheet, .gen-fields, .inspector, .focus-mode, .detail-pane.open, main');
  if (!scroller) return;
  const box = field.getBoundingClientRect();
  const bounds = scroller.getBoundingClientRect();
  const tabs = scroller.matches('main') ? scroller.querySelector('.tabs') : null;
  const top = bounds.top + (tabs?.clientHeight ?? 0) + 12;
  const nav = scroller.matches('main') && document.querySelector<HTMLElement>('.bottom-nav');
  const viewport = window.visualViewport;
  const bottom = Math.min(bounds.bottom, viewport ? viewport.offsetTop + viewport.height : innerHeight,
    nav && nav.offsetHeight ? nav.getBoundingClientRect().top : Infinity) - 24;
  let y = box.top + box.height / 2;
  if (field instanceof HTMLTextAreaElement && box.height > bottom - top) {
    const mirror = field.cloneNode() as HTMLTextAreaElement;
    mirror.removeAttribute('id');
    mirror.rows = 1;
    mirror.value = field.value.slice(0, field.selectionEnd) + '\u200b';
    Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', pointerEvents: 'none', left: '0', top: '0',
      width: box.width + 'px', height: '0', minHeight: '0', overflow: 'hidden' });
    field.after(mirror);
    y = box.top + mirror.scrollHeight - 14;
    mirror.remove();
  }
  if (y < top + 18 || y > bottom - 18) scroller.scrollTop += y - (top + bottom) / 2;
}

export function useMobileEditing() {
  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    let frame = 0;
    function update() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const field = document.activeElement;
        const editing = field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement;
        const touch = matchMedia('(pointer: coarse), (max-width: 767px)').matches;
        const keyboard = editing && touch && viewport && viewport.scale === 1 && innerHeight - viewport.height > 100;
        root.classList.toggle('keyboard', !!keyboard);
        root.style.setProperty('--visible-h', keyboard ? viewport.height + 'px' : '100dvh');
        root.style.setProperty('--visible-top', keyboard ? viewport.offsetTop + 'px' : '0px');
        if (editing && touch) revealCaret(field);
      });
    }
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    for (const event of ['focusin', 'focusout', 'input']) document.addEventListener(event, update);
    return () => {
      cancelAnimationFrame(frame);
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      for (const event of ['focusin', 'focusout', 'input']) document.removeEventListener(event, update);
    };
  }, []);
}
