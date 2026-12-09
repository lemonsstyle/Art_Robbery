import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let nextDialogId = 0;
let openDialogs: number[] = [];
let scrollLocks = 0;
let previousOverflow = "";

function lockScroll() {
  if (scrollLocks === 0) {
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  scrollLocks += 1;
}

function unlockScroll() {
  scrollLocks = Math.max(0, scrollLocks - 1);
  if (scrollLocks === 0) document.body.style.overflow = previousOverflow;
}

interface DialogFocusOptions {
  onClose?: () => void;
  initialFocus?: "container" | "first" | RefObject<HTMLElement | null>;
  lockScroll?: boolean;
}

export function useDialogFocus<T extends HTMLElement>(
  open: boolean,
  options: DialogFocusOptions = {}
) {
  const ref = useRef<T>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!open) return;
    const id = ++nextDialogId;
    const container = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openDialogs = [...openDialogs, id];

    const lock = optionsRef.current.lockScroll !== false;
    if (lock) lockScroll();

    const frame = window.requestAnimationFrame(() => {
      const initialFocus = optionsRef.current.initialFocus;
      if (initialFocus && typeof initialFocus === "object") {
        initialFocus.current?.focus();
        return;
      }
      if (initialFocus === "first") {
        const first = container?.querySelector<HTMLElement>(FOCUSABLE);
        (first ?? container)?.focus();
        return;
      }
      container?.focus();
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== id) return;
      const onClose = optionsRef.current.onClose;
      if (event.key === "Escape") {
        if (onClose) {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        } else {
          event.stopPropagation();
        }
        return;
      }
      if (event.key !== "Tab" || !container) return;

      const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (node) => node.offsetParent !== null || node === document.activeElement
      );
      if (nodes.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && container.contains(active);

      if (event.shiftKey) {
        if (!inside || active === first || active === container) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      openDialogs = openDialogs.filter((dialogId) => dialogId !== id);
      if (lock) unlockScroll();
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);

  return ref;
}
