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
import type { DiaryEntry } from '../types';
import { DiaryGridPage, PAGE_SIZE } from './DiaryGridPage';

export interface DiaryFlipBookHandle {
  flipNext: () => void;
  flipPrev: () => void;
  turnToPage: (pageIndex: number) => void;
}

export interface FlipStatus {
  currentPage: number; // 0-based index of left/visible page
  totalPages: number;
  contentPageCount: number;
  orientation: FlipOrientation;
}

interface DiaryFlipBookProps {
  entries: DiaryEntry[];
  targetPageRef?: React.MutableRefObject<number | null>;
  onStatusChange: (status: FlipStatus) => void;
  onZoom: (src: string, entry: DiaryEntry) => void;
  onEdit: (entry: DiaryEntry) => void;
  onDelete: (entry: DiaryEntry) => void;
  onAddNew: () => void;
}

interface LogicalPage {
  key: string;
  entries: DiaryEntry[];
  isBlankTrailing: boolean;
}

export const DiaryFlipBook = forwardRef<DiaryFlipBookHandle, DiaryFlipBookProps>(
  function DiaryFlipBook(
    { entries, targetPageRef, onStatusChange, onZoom, onEdit, onDelete, onAddNew },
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

    // Track viewport breakpoints & resize crisply
    useEffect(() => {
      function measure() {
        const mobile = window.innerWidth < 768;
        setIsMobile(mobile);
        const hostWidth = shellRef.current?.clientWidth || window.innerWidth - 28;
        if (mobile) {
          const w = Math.max(280, Math.min(430, Math.floor(hostWidth - 18)));
          const h = Math.max(460, Math.min(580, Math.floor(window.innerHeight * 0.65)));
          setDimensions((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
        } else {
          // Two-page spread fits comfortably inside the open cover shell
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

    // Chunk entries into pages of 4 (PAGE_SIZE). Pad to even count on desktop landscape.
    const pages = useMemo<LogicalPage[]>(() => {
      const list: LogicalPage[] = [];
      for (let i = 0; i < entries.length; i += PAGE_SIZE) {
        const chunk = entries.slice(i, i + PAGE_SIZE);
        list.push({
          key: `page-${i / PAGE_SIZE}`,
          entries: chunk,
          isBlankTrailing: false,
        });
      }
      if (list.length === 0) {
        list.push({ key: 'empty-0', entries: [], isBlankTrailing: false });
      }
      if (!isMobile && list.length % 2 === 1) {
        list.push({ key: `blank-trail-${list.length}`, entries: [], isBlankTrailing: true });
      }
      return list;
    }, [entries, isMobile]);

    const contentPageCount = useMemo(
      () => Math.max(1, Math.ceil(entries.length / PAGE_SIZE)),
      [entries.length]
    );

    // Create detached page DOM slots owned by StPageFlip; React renders inside them via portals
    const pageElements = useMemo<HTMLDivElement[]>(() => {
      return pages.map((page) => {
        const el = document.createElement('div');
        el.className = 'diary-flip-page';
        el.setAttribute('data-density', 'soft');
        el.setAttribute('data-page-key', page.key);
        return el;
      });
    }, [pages]);

    // Mount / rebuild PageFlip whenever page count, portrait/landscape, or size changes
    useEffect(() => {
      const host = flipHostRef.current;
      if (!host) return;

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      // Clear any previous instance cleanly
      if (pageFlipRef.current) {
        try {
          pageFlipRef.current.destroy();
        } catch {
          // ignore cleanup errors on unmounted nodes
        }
        pageFlipRef.current = null;
      }

      // Fresh mount target div inside host (PageFlip wraps/moves children inside it)
      host.innerHTML = '';
      const mountEl = document.createElement('div');
      mountEl.className = 'flipbook-mount';
      host.appendChild(mountEl);

      // Append detached React portal targets into mountEl for loadFromHTML
      pageElements.forEach((el) => {
        mountEl.appendChild(el);
      });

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

      flip.on('flip', (e) => {
        const nextPage = typeof e.data === 'number' ? e.data : flip.getCurrentPageIndex();
        currentPageRef.current = nextPage;
        onStatusChangeRef.current({
          currentPage: nextPage,
          totalPages: flip.getPageCount(),
          contentPageCount,
          orientation: flip.getOrientation(),
        });
      });

      flip.on('changeState', (e) => {
        const state: FlipState = e.data;
        if (state === 'user_fold' || state === 'flipping') {
          isFlipBusyRef.current = true;
        } else {
          // Slight cooldown so a just-released drag never triggers a photo click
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

      onStatusChangeRef.current({
        currentPage: flip.getCurrentPageIndex(),
        totalPages: flip.getPageCount(),
        contentPageCount,
        orientation: flip.getOrientation(),
      });

      return () => {
        try {
          flip.destroy();
        } catch {
          // ignore
        }
        pageFlipRef.current = null;
      };
    }, [pageElements, contentPageCount, dimensions.width, dimensions.height, isMobile, targetPageRef]);

    // Natural flick helper: fast short mouse/touch swipes finish the turn even before halfway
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
      // Fast horizontal flick (> 0.42 px/ms, > 48px, mostly horizontal)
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

        {/* Portals mount live React 2x2 grids right inside StPageFlip's page elements */}
        {pageElements.map((el, idx) => {
          const page = pages[idx];
          const side: 'left' | 'right' | 'single' = isMobile
            ? 'single'
            : idx % 2 === 0
              ? 'left'
              : 'right';
          return createPortal(
            <DiaryGridPage
              entries={page.entries}
              pageNumber={idx + 1}
              totalPages={page.isBlankTrailing ? pages.length : Math.max(contentPageCount, pages.length)}
              side={side}
              isBlankTrailing={page.isBlankTrailing}
              isFlipBusyRef={isFlipBusyRef}
              onZoom={onZoom}
              onEdit={onEdit}
              onDelete={onDelete}
              onAddNew={onAddNew}
            />,
            el,
            page.key
          );
        })}
      </div>
    );
  }
);
