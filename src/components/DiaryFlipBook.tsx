import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { PageFlip, type FlipOrientation, type FlipState } from 'page-flip';
import { sortPageEntries } from '../db';
import type { DiaryEntry, DiaryPage } from '../types';
import { DiaryGridPage } from './DiaryGridPage';

export interface DiaryFlipBookHandle {
  flipNext: () => void;
  flipPrev: () => void;
  turnToPage: (pageIndex: number) => void;
  getCurrentPageIndex: () => number;
}

export interface FlipStatus {
  currentPage: number; // 0-based index of left/visible page
  totalPages: number;
  orientation: FlipOrientation;
  activePageId: string | null;
  activeIsReadyNew: boolean;
}

interface DiaryFlipBookProps {
  pages: DiaryPage[];
  entries: DiaryEntry[];
  targetPageRef?: React.MutableRefObject<number | null>;
  onStatusChange: (status: FlipStatus) => void;
  onZoom: (src: string, entry: DiaryEntry) => void;
  onEdit: (entry: DiaryEntry) => void;
  onDelete: (entry: DiaryEntry) => void;
  onAddToPage: (pageId: string, isReadyNewPage?: boolean) => void;
  onRemoveEmptyPage: (pageId: string) => void;
}

interface RenderSlot {
  key: string;
  pageId: string;
  entries: DiaryEntry[];
  isReadyNewPage: boolean;
}

export const DiaryFlipBook = forwardRef<DiaryFlipBookHandle, DiaryFlipBookProps>(
  function DiaryFlipBook(
    {
      pages,
      entries,
      targetPageRef,
      onStatusChange,
      onZoom,
      onEdit,
      onDelete,
      onAddToPage,
      onRemoveEmptyPage,
    },
    ref
  ) {
    const shellRef = useRef<HTMLDivElement | null>(null);
    const flipHostRef = useRef<HTMLDivElement | null>(null);
    const pageFlipRef = useRef<PageFlip | null>(null);
    const isFlipBusyRef = useRef(false);
    const gestureRef = useRef<{ x: number; y: number; time: number } | null>(null);
    const currentPageRef = useRef(0);
    const onStatusChangeRef = useRef(onStatusChange);
    onStatusChangeRef.current = onStatusChange;

    const [isMobile, setIsMobile] = useState(() =>
      typeof window !== 'undefined' ? window.innerWidth < 768 : false
    );
    const [dimensions, setDimensions] = useState<{ width: number; height: number }>(() =>
      typeof window !== 'undefined' && window.innerWidth < 768
        ? { width: Math.min(360, Math.max(280, window.innerWidth - 34)), height: 500 }
        : { width: 455, height: 540 }
    );

    useEffect(() => {
      function measure() {
        const mobile = window.innerWidth < 768;
        setIsMobile(mobile);
        const hostWidth = shellRef.current?.clientWidth || window.innerWidth - 28;
        if (mobile) {
          const w = Math.max(280, Math.min(430, Math.floor(hostWidth - 18)));
          const h = Math.max(460, Math.min(580, Math.floor(window.innerHeight * 0.64)));
          setDimensions((prev) =>
            prev.width === w && prev.height === h ? prev : { width: w, height: h }
          );
        } else {
          const maxSpreadW = Math.min(960, Math.max(640, hostWidth - 28));
          const pageW = Math.floor(maxSpreadW / 2);
          const pageH = Math.max(460, Math.min(560, Math.floor(window.innerHeight * 0.66)));
          setDimensions((prev) =>
            prev.width === pageW && prev.height === pageH ? prev : { width: pageW, height: pageH }
          );
        }
      }

      measure();
      const ro = new ResizeObserver(measure);
      if (shellRef.current) ro.observe(shellRef.current);
      window.addEventListener('resize', measure);
      return () => {
        ro.disconnect();
        window.removeEventListener('resize', measure);
      };
    }, []);

    // Group entries strictly by their permanent pageId (never auto-reflowing!)
    const slots = useMemo<RenderSlot[]>(() => {
      const byPage = new Map<string, DiaryEntry[]>();
      for (const entry of entries) {
        if (!entry.pageId) continue;
        const arr = byPage.get(entry.pageId) ?? [];
        arr.push(entry);
        byPage.set(entry.pageId, arr);
      }

      const orderedPages = [...pages].sort((a, b) => a.order - b.order);
      const list: RenderSlot[] = orderedPages.map((page) => ({
        key: `page-${page.id}`,
        pageId: page.id,
        entries: sortPageEntries(byPage.get(page.id) ?? []),
        isReadyNewPage: false,
      }));

      if (list.length === 0) {
        list.push({
          key: 'ready-new-0',
          pageId: '__new_0__',
          entries: [],
          isReadyNewPage: true,
        });
      }

      // Always keep a ready blank page reachable after a non-empty last page
      // so the user can turn straight past a 1-photo page and add the next photo on a new page!
      const lastSlot = list[list.length - 1];
      if (lastSlot && lastSlot.entries.length > 0) {
        list.push({
          key: `ready-new-after-${lastSlot.pageId}`,
          pageId: `__new_after_${list.length}__`,
          entries: [],
          isReadyNewPage: true,
        });
      }

      // On desktop two-page spread, keep even page count so the spread stays balanced
      if (!isMobile && list.length % 2 === 1) {
        list.push({
          key: `ready-new-pad-${list.length}`,
          pageId: `__new_pad_${list.length}__`,
          entries: [],
          isReadyNewPage: true,
        });
      }

      return list;
    }, [pages, entries, isMobile]);

    const slotsRef = useRef(slots);
    slotsRef.current = slots;

    // Create stable detached page DOM nodes for StPageFlip (Portals render live React inside them)
    const slotKeysSignature = slots.map((s) => s.key).join('|');
    const pageElements = useMemo<HTMLDivElement[]>(() => {
      return slots.map((slot) => {
        const el = document.createElement('div');
        el.className = 'diary-flip-page';
        el.setAttribute('data-density', 'soft');
        el.setAttribute('data-page-key', slot.key);
        return el;
      });
      // Only recreate DOM wrappers when the actual ordered page slot keys change!
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [slotKeysSignature]);

    function emitStatus(flip: PageFlip) {
      const idx = flip.getCurrentPageIndex();
      const slot = slotsRef.current[idx] ?? slotsRef.current[0];
      onStatusChangeRef.current({
        currentPage: idx,
        totalPages: flip.getPageCount(),
        orientation: flip.getOrientation(),
        activePageId: slot?.pageId ?? null,
        activeIsReadyNew: Boolean(slot?.isReadyNewPage),
      });
    }

    useEffect(() => {
      const host = flipHostRef.current;
      if (!host) return;

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (pageFlipRef.current) {
        try {
          pageFlipRef.current.destroy();
        } catch {
          // ignore
        }
        pageFlipRef.current = null;
      }

      host.innerHTML = '';
      const mountEl = document.createElement('div');
      mountEl.className = 'flipbook-mount';
      host.appendChild(mountEl);

      pageElements.forEach((el) => mountEl.appendChild(el));

      const desiredStart =
        targetPageRef?.current !== null && targetPageRef?.current !== undefined
          ? targetPageRef.current
          : currentPageRef.current;
      const safeStart = Math.max(0, Math.min(pageElements.length - 1, desiredStart));
      if (targetPageRef) targetPageRef.current = null;

      const flip = new PageFlip(mountEl, {
        width: dimensions.width,
        height: dimensions.height,
        size: 'fixed',
        minWidth: 260,
        maxWidth: 520,
        minHeight: 420,
        maxHeight: 620,
        drawShadow: !prefersReduced,
        maxShadowOpacity: prefersReduced ? 0 : 0.48,
        flippingTime: prefersReduced ? 1 : 680,
        usePortrait: isMobile,
        showCover: false,
        autoSize: false,
        mobileScrollSupport: false,
        swipeDistance: 32,
        clickEventForward: true,
        useMouseEvents: true,
        disableFlipByClick: true,
        showPageCorners: !prefersReduced,
        startPage: safeStart,
      });

      flip.on('flip', () => {
        currentPageRef.current = flip.getCurrentPageIndex();
        emitStatus(flip);
      });

      flip.on('changeState', (e) => {
        const state: FlipState = e.data;
        if (state === 'user_fold' || state === 'flipping') {
          isFlipBusyRef.current = true;
        } else {
          window.setTimeout(() => {
            if (pageFlipRef.current?.getState() === 'read') {
              isFlipBusyRef.current = false;
            }
          }, 80);
        }
      });

      flip.loadFromHTML(pageElements);
      pageFlipRef.current = flip;
      currentPageRef.current = flip.getCurrentPageIndex();
      emitStatus(flip);

      return () => {
        try {
          flip.destroy();
        } catch {
          // ignore
        }
        pageFlipRef.current = null;
      };
    }, [pageElements, dimensions.width, dimensions.height, isMobile, targetPageRef]);

    function handleGestureStart(x: number, y: number) {
      gestureRef.current = { x, y, time: Date.now() };
    }

    function handleGestureEnd(x: number, y: number) {
      const start = gestureRef.current;
      gestureRef.current = null;
      const flip = pageFlipRef.current;
      if (!start || !flip) return;
      const dx = x - start.x;
      const dy = y - start.y;
      const dt = Math.max(1, Date.now() - start.time);
      const velocity = Math.abs(dx) / dt;
      if (dt < 260 && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4 && velocity > 0.42) {
        if (flip.getState() === 'read') {
          if (dx < 0) flip.flipNext('bottom');
          else flip.flipPrev('bottom');
        }
      }
    }

    useImperativeHandle(ref, () => ({
      flipNext() {
        const flip = pageFlipRef.current;
        if (!flip) return;
        const curr = flip.getCurrentPageIndex();
        const total = flip.getPageCount();
        const step = isMobile ? 1 : 2;
        if (curr + step < total || curr < total - 1) {
          flip.flipNext('bottom');
        }
      },
      flipPrev() {
        const flip = pageFlipRef.current;
        if (!flip) return;
        if (flip.getCurrentPageIndex() > 0) {
          flip.flipPrev('bottom');
        }
      },
      turnToPage(pageIndex: number) {
        const flip = pageFlipRef.current;
        if (!flip) return;
        const clamped = Math.max(0, Math.min(flip.getPageCount() - 1, pageIndex));
        currentPageRef.current = clamped;
        flip.turnToPage(clamped);
        emitStatus(flip);
      },
      getCurrentPageIndex() {
        return currentPageRef.current;
      },
    }));

    return (
      <div
        ref={shellRef}
        className={`flipbook-shell ${isMobile ? 'is-mobile' : 'is-desktop'}`}
        onPointerDown={(e) => handleGestureStart(e.clientX, e.clientY)}
        onPointerUp={(e) => handleGestureEnd(e.clientX, e.clientY)}
      >
        <div className="flipbook-cover-frame">
          <div className="flipbook-stage" ref={flipHostRef} />
          <span className="open-book-ribbon" aria-hidden="true" />
        </div>

        {pageElements.map((el, idx) => {
          const slot = slots[idx];
          if (!slot) return null;
          const side: 'left' | 'right' | 'single' = isMobile
            ? 'single'
            : idx % 2 === 0
              ? 'left'
              : 'right';
          return createPortal(
            <DiaryGridPage
              pageId={slot.pageId}
              entries={slot.entries}
              pageNumber={idx + 1}
              totalPages={slots.length}
              side={side}
              isReadyNewPage={slot.isReadyNewPage}
              canRemovePage={!slot.isReadyNewPage && slot.entries.length === 0 && pages.length > 1}
              isFlipBusyRef={isFlipBusyRef}
              onZoom={onZoom}
              onEdit={onEdit}
              onDelete={onDelete}
              onAddToPage={onAddToPage}
              onRemoveEmptyPage={onRemoveEmptyPage}
            />,
            el,
            slot.key
          );
        })}
      </div>
    );
  }
);
