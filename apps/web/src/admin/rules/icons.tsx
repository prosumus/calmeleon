/** Small drawings for buttons. The buttons carry the label. */
const icon = (path: string) =>
  function Icon() {
    return (
      <svg
        viewBox="0 0 16 16"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d={path} />
      </svg>
    );
  };

export const PlusIcon = icon("M8 3v10M3 8h10");
export const RemoveIcon = icon("M4 4l8 8M12 4l-8 8");
export const UpIcon = icon("M4 10l4-4 4 4");
export const DownIcon = icon("M4 6l4 4 4-4");
export const UndoIcon = icon("M3 6h7a3.5 3.5 0 010 7H6M3 6l3-3M3 6l3 3");
export const RedoIcon = icon("M13 6H6a3.5 3.5 0 000 7h4M13 6l-3-3M13 6l-3 3");
export const GripIcon = icon("M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01");
