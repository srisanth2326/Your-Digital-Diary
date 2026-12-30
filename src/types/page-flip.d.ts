declare module 'page-flip' {
  export type FlipState = 'user_fold' | 'fold_corner' | 'flipping' | 'read';
  export type FlipOrientation = 'portrait' | 'landscape';

  export interface PageFlipSettings {
    startPage?: number;
    size?: 'fixed' | 'stretch';
    width: number;
    height: number;
    minWidth?: number;
    maxWidth?: number;
    minHeight?: number;
    maxHeight?: number;
    drawShadow?: boolean;
    flippingTime?: number;
    usePortrait?: boolean;
    startZIndex?: number;
    autoSize?: boolean;
    maxShadowOpacity?: number;
    showCover?: boolean;
    mobileScrollSupport?: boolean;
    swipeDistance?: number;
    clickEventForward?: boolean;
    useMouseEvents?: boolean;
    disableFlipByClick?: boolean;
    showPageCorners?: boolean;
  }

  export interface FlipEvent<T = number | FlipState | FlipOrientation> {
    data: T;
    object: PageFlip;
  }

  export class PageFlip {
    constructor(htmlParent: HTMLElement, settings: PageFlipSettings);
    loadFromHTML(items: NodeListOf<HTMLElement> | HTMLElement[]): void;
    updateFromHtml(items: NodeListOf<HTMLElement> | HTMLElement[]): void;
    destroy(): void;
    update(): void;
    getPageCount(): number;
    getCurrentPageIndex(): number;
    getOrientation(): FlipOrientation;
    getState(): FlipState;
    turnToPage(pageNum: number): void;
    turnToNextPage(): void;
    turnToPrevPage(): void;
    flipNext(corner?: 'top' | 'bottom'): void;
    flipPrev(corner?: 'top' | 'bottom'): void;
    flip(pageNum: number, corner?: 'top' | 'bottom'): void;
    on(event: 'flip', callback: (e: FlipEvent<number>) => void): this;
    on(event: 'changeState', callback: (e: FlipEvent<FlipState>) => void): this;
    on(event: 'changeOrientation', callback: (e: FlipEvent<FlipOrientation>) => void): this;
    on(event: 'init', callback: (e: FlipEvent<{ page: number; mode: FlipOrientation }>) => void): this;
    off(event: string): void;
  }
}
