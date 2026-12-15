import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { XTheme } from '../domain/types';
import tokensCss from '../../design/tokens.css?inline';
import kitCss from '../../design/kit.css?inline';

export interface ShadowMountHandle {
  host: HTMLDivElement;
  shadowRoot: ShadowRoot;
  container: HTMLDivElement;
  render(node: ReactNode): void;
  setTheme(theme: XTheme): void;
  unmount(): void;
}

const COMBINED_CSS = `${tokensCss}\n${kitCss}`;

export type InlineBadgeMode = 'inline' | 'cell-overlay';

export function createShadowHost(
  hostRole: string,
  theme: XTheme,
  badgeMode: InlineBadgeMode = 'inline',
): ShadowMountHandle {
  const host = document.createElement('div');
  host.setAttribute('data-tsm-host', hostRole);
  host.setAttribute('data-theme', theme);
  host.style.display = hostRole === 'inline-badge' ? 'inline-block' : 'block';
  host.style.width = hostRole === 'sidebar' ? '100%' : 'auto';
  if (hostRole === 'inline-badge') {
    host.style.overflowAnchor = 'none';
    if (badgeMode === 'cell-overlay') {
      host.setAttribute('data-tsm-badge-mode', 'cell-overlay');
      Object.assign(host.style, {
        position: 'absolute',
        top: '14px',
        right: '122px',
        zIndex: '20',
        pointerEvents: 'auto',
        maxWidth: '210px',
      });
    }
  }

  const shadowRoot = host.attachShadow({ mode: 'open' });
  const styleEl = document.createElement('style');
  styleEl.textContent = COMBINED_CSS;
  shadowRoot.appendChild(styleEl);

  const container = document.createElement('div');
  container.className = 'tsm-root';
  // Prevent Shadow DOM retargeted keyboard events from triggering X global hotkeys (n, /, g+h, etc.)
  const stopKeyLeak = (e: Event) => {
    e.stopPropagation();
  };
  container.addEventListener('keydown', stopKeyLeak);
  container.addEventListener('keypress', stopKeyLeak);
  container.addEventListener('keyup', stopKeyLeak);
  shadowRoot.appendChild(container);

  const pointerEvents = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'touchstart'] as const;
  const stopPointerLeak = (e: Event) => {
    e.stopPropagation();
  };
  if (hostRole === 'inline-badge') {
    for (const ev of pointerEvents) shadowRoot.addEventListener(ev, stopPointerLeak);
  }

  const root: Root = createRoot(container);

  return {
    host,
    shadowRoot,
    container,
    render(node: ReactNode) {
      root.render(node);
    },
    setTheme(nextTheme: XTheme) {
      if (host.getAttribute('data-theme') !== nextTheme) {
        host.setAttribute('data-theme', nextTheme);
      }
    },
    unmount() {
      container.removeEventListener('keydown', stopKeyLeak);
      container.removeEventListener('keypress', stopKeyLeak);
      container.removeEventListener('keyup', stopKeyLeak);
      if (hostRole === 'inline-badge') {
        for (const ev of pointerEvents) shadowRoot.removeEventListener(ev, stopPointerLeak);
      }
      root.unmount();
      host.remove();
    },
  };
}
