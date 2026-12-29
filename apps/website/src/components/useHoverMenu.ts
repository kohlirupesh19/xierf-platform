'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';

/** Long enough to move the pointer diagonally into the menu, short enough not to feel stuck open. */
const CLOSE_DELAY_MS = 220;
/** Brushing past a neighbouring button on the way into the open menu must not switch menus. */
const SWITCH_DELAY_MS = 160;

interface HoverMenuProps {
  onPointerEnter: (event: PointerEvent) => void;
  onPointerLeave: (event: PointerEvent) => void;
}

interface HoverMenu {
  openMenu: string | null;
  closeMenu: () => void;
  toggleMenu: (id: string) => void;
  hoverProps: (id: string) => HoverMenuProps;
}

/** One open dropdown at a time: opens on mouse hover, on click, on tap and from the keyboard. */
export function useHoverMenu(): HoverMenu {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const pendingChange = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openedByHover = useRef(false);

  const cancelPending = useCallback(() => {
    if (pendingChange.current) clearTimeout(pendingChange.current);
    pendingChange.current = null;
  }, []);

  useEffect(() => cancelPending, [cancelPending]);

  const closeMenu = useCallback(() => {
    cancelPending();
    openedByHover.current = false;
    setOpenMenu(null);
  }, [cancelPending]);

  const toggleMenu = useCallback(
    (id: string) => {
      cancelPending();
      // Hover has already opened the menu, so the first click keeps it open instead of closing it.
      const keepOpen = openedByHover.current;
      openedByHover.current = false;
      setOpenMenu((current) => (current === id && !keepOpen ? null : id));
    },
    [cancelPending],
  );

  const hoverProps = useCallback(
    (id: string): HoverMenuProps => ({
      onPointerEnter: (event) => {
        if (event.pointerType !== 'mouse') return;
        cancelPending();
        if (openMenu === id) return;
        const open = () => {
          openedByHover.current = true;
          setOpenMenu(id);
        };
        if (openMenu === null) open();
        else pendingChange.current = setTimeout(open, SWITCH_DELAY_MS);
      },
      onPointerLeave: (event) => {
        if (event.pointerType !== 'mouse') return;
        cancelPending();
        pendingChange.current = setTimeout(closeMenu, CLOSE_DELAY_MS);
      },
    }),
    [cancelPending, closeMenu, openMenu],
  );

  return { openMenu, closeMenu, toggleMenu, hoverProps };
}
