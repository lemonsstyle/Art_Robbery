import { useDialogFocus } from "../hooks/useDialogFocus";

interface ConfirmDialogProps {
  open: boolean;
  eyebrow: string;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  eyebrow,
  title,
  body,
  confirmLabel,
  cancelLabel = "取消",
  onConfirm,
  onCancel
}: ConfirmDialogProps) {
  const dialogRef = useDialogFocus<HTMLDivElement>(open, {
    onClose: onCancel,
    initialFocus: "first"
  });

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        className="modal confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
        tabIndex={-1}
        ref={dialogRef}
      >
        <p className="eyebrow">{eyebrow}</p>
        <h2 id="confirm-title">{title}</h2>
        <p id="confirm-body" className="confirm-dialog__body">
          {body}
        </p>
        <div className="confirm-dialog__actions">
          <button className="btn btn--primary" type="button" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button className="btn btn--ghost btn--danger" type="button" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
