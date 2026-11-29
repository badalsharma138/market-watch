import { useEffect, type RefObject } from 'react';

/**
 * Calls `onOutside` when the user presses anywhere outside the element.
 * Used to close the dropdown. Listens only while `active` is true.
 */
export function useClickOutside(
  ref: RefObject<HTMLElement | null>,
  onOutside: () => void,
  active: boolean,
): void {
  useEffect(() => {
    if (!active) return;

    const handlePointerDown = (event: PointerEvent) => {
      const element = ref.current;
      if (element && !element.contains(event.target as Node)) onOutside();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    // The cleanup runs when `active` turns false or the component unmounts.
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [ref, onOutside, active]);
}
