import React, { useEffect } from "react";

interface ModalProps {
  children: React.ReactNode;
  onClose: () => void;
  titleId?: string;
  maxWidth?: string;
  zIndexClass?: string;
}

export function Modal({
  children,
  onClose,
  titleId,
  maxWidth = "max-w-lg",
  zIndexClass = "z-50",
}: ModalProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-[2px]`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className={`bg-white rounded-xl border border-slate-200 shadow-2xl w-full ${maxWidth} max-h-[92vh] overflow-auto scrollbar-thin`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
