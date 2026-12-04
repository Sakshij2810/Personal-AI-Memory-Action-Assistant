import { useEffect, useId } from "react";
import { createPortal } from "react-dom";
import { FiX } from "react-icons/fi";

interface PopupProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}

const Popup = ({
  isOpen,
  onClose,
  title,
  description,
  children,
  maxWidth = "max-w-lg",
}: PopupProps) => {
  const titleId = useId();

  // Handle Escape key and prevent background scrolling.
  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative flex max-h-[85vh] w-full ${maxWidth} flex-col overflow-hidden rounded-2xl theme-border theme-surface shadow-2xl animate-in fade-in zoom-in-95 duration-200`}
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-4 border-b theme-border theme-surface px-6 py-5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold theme-text">
              {title}
            </h2>

            {description && (
              <p className="mt-1 truncate text-sm theme-text-secondary">
                {description}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close popup"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg theme-text-muted transition theme-hover"
          >
            <FiX size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 overflow-y-auto p-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
};

export default Popup;
