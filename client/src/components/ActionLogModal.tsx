import { CloseIcon } from "./Icons";
import { useDialogFocus } from "../hooks/useDialogFocus";

export interface LogEntry {
  key: number;
  text: string;
}

interface ActionLogModalProps {
  open: boolean;
  roomCode: string;
  entries: LogEntry[];
  onClose: () => void;
}

export function ActionLogModal({ open, roomCode, entries, onClose }: ActionLogModalProps) {
  const dialogRef = useDialogFocus<HTMLDivElement>(open, {
    onClose,
    initialFocus: "first"
  });

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal log-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="log-title"
        tabIndex={-1}
        ref={dialogRef}
      >
        <header className="modal__head">
          <div>
            <p className="eyebrow">TABLE LOG · ROOM {roomCode}</p>
            <h2 id="log-title">最近动作</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            onClick={onClose}
            aria-label="关闭记录"
          >
            <CloseIcon />
          </button>
        </header>

        {entries.length === 0 ? (
          <p className="log-empty">还没有动作。打出一张牌，这里会按顺序记下来。</p>
        ) : (
          <ol className="log-list">
            {entries.map((entry, index) => (
              <li className="log-entry" key={entry.key}>
                <span className="log-entry__index">{String(index + 1).padStart(2, "0")}</span>
                <span>{entry.text}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
