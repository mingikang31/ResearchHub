// One consistent 16px stroke icon family. Every icon inherits currentColor.
import type { ReactNode } from "react";

type IconProps = { size?: number; className?: string; strokeWidth?: number };

function Icon({ size = 16, className, strokeWidth = 1.4, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  );
}

export const IconLibrary = (p: IconProps) => (
  <Icon {...p}><path d="M3 2.5v11M6 2.5v11M9.2 3.1l3.3 10.2" /><path d="M2 13.5h12" /></Icon>
);
export const IconClock = (p: IconProps) => (
  <Icon {...p}><circle cx="8" cy="8" r="5.75" /><path d="M8 4.75V8l2.25 1.5" /></Icon>
);
export const IconBookmark = (p: IconProps) => (
  <Icon {...p}><path d="M4.25 2.25h7.5v11.5L8 11l-3.75 2.75z" /></Icon>
);
export const IconBookmarkFilled = (p: IconProps) => (
  <Icon {...p}><path d="M4.25 2.25h7.5v11.5L8 11l-3.75 2.75z" fill="currentColor" /></Icon>
);
export const IconCompass = (p: IconProps) => (
  <Icon {...p}><circle cx="8" cy="8" r="5.75" /><path d="M10.4 5.6 9 9 5.6 10.4 7 7z" /></Icon>
);
export const IconSearch = (p: IconProps) => (
  <Icon {...p}><circle cx="7" cy="7" r="4.25" /><path d="m10.25 10.25 3.25 3.25" /></Icon>
);
export const IconNotebook = (p: IconProps) => (
  <Icon {...p}><rect x="3.25" y="2.25" width="9.5" height="11.5" rx="1.5" /><path d="M5.75 5.5h4.5M5.75 8h4.5M5.75 10.5h2.5" /></Icon>
);
export const IconSparkle = (p: IconProps) => (
  <Icon {...p}><path d="M8 2.25 9.3 6.7 13.75 8 9.3 9.3 8 13.75 6.7 9.3 2.25 8 6.7 6.7z" /></Icon>
);
export const IconGraph = (p: IconProps) => (
  <Icon {...p}><circle cx="8" cy="8" r="1.75" /><circle cx="3.25" cy="3.75" r="1.25" /><circle cx="12.75" cy="4.25" r="1.25" /><circle cx="11.75" cy="12.5" r="1.25" /><circle cx="3.5" cy="12" r="1.25" /><path d="m4.2 4.6 2.5 2.3M11.8 5 9.4 7.1M10.9 11.5 9.2 9.3M4.4 11.2l2.3-2" /></Icon>
);
export const IconSettings = (p: IconProps) => (
  <Icon {...p}><circle cx="8" cy="8" r="2" /><path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.6 3.6l1.05 1.05M11.35 11.35l1.05 1.05M3.6 12.4l1.05-1.05M11.35 4.65l1.05-1.05" /></Icon>
);
export const IconPlus = (p: IconProps) => (
  <Icon {...p}><path d="M8 3v10M3 8h10" /></Icon>
);
export const IconMinus = (p: IconProps) => (
  <Icon {...p}><path d="M3 8h10" /></Icon>
);
export const IconEdit = (p: IconProps) => (
  <Icon {...p}><path d="m10.5 2.75 2.75 2.75L6 12.75H3.25V10z" /><path d="m9 4.25 2.75 2.75" /></Icon>
);
export const IconTrash = (p: IconProps) => (
  <Icon {...p}><path d="M2.75 4.25h10.5M6.25 4.25v-1.5h3.5v1.5M4.25 4.25l.6 8.6a1 1 0 0 0 1 .9h4.3a1 1 0 0 0 1-.9l.6-8.6" /></Icon>
);
export const IconUpload = (p: IconProps) => (
  <Icon {...p}><path d="M8 10V2.75M5 5.5l3-3 3 3" /><path d="M2.75 10.5v1.25c0 .83.67 1.5 1.5 1.5h7.5c.83 0 1.5-.67 1.5-1.5V10.5" /></Icon>
);
export const IconLink = (p: IconProps) => (
  <Icon {...p}><path d="M6.75 9.25a2.5 2.5 0 0 0 3.55 0l2.2-2.2a2.5 2.5 0 0 0-3.55-3.55l-.7.7" /><path d="M9.25 6.75a2.5 2.5 0 0 0-3.55 0l-2.2 2.2a2.5 2.5 0 0 0 3.55 3.55l.7-.7" /></Icon>
);
export const IconExternal = (p: IconProps) => (
  <Icon {...p}><path d="M9.25 2.75h4v4M13.25 2.75 7.5 8.5" /><path d="M11.75 9.5v2.75c0 .55-.45 1-1 1h-7c-.55 0-1-.45-1-1v-7c0-.55.45-1 1-1H6.5" /></Icon>
);
export const IconFolder = (p: IconProps) => (
  <Icon {...p}><path d="M2.25 4.75c0-.55.45-1 1-1h3l1.5 1.5h5c.55 0 1 .45 1 1v5.5c0 .55-.45 1-1 1h-9.5c-.55 0-1-.45-1-1z" /></Icon>
);
export const IconFile = (p: IconProps) => (
  <Icon {...p}><path d="M4 2.25h5l3 3v8c0 .28-.22.5-.5.5h-7a.5.5 0 0 1-.5-.5z" /><path d="M9 2.25v3h3" /></Icon>
);
export const IconChevronRight = (p: IconProps) => (
  <Icon {...p}><path d="m6 3.5 4.5 4.5L6 12.5" /></Icon>
);
export const IconChevronDown = (p: IconProps) => (
  <Icon {...p}><path d="M3.5 6 8 10.5 12.5 6" /></Icon>
);
export const IconArrowLeft = (p: IconProps) => (
  <Icon {...p}><path d="M13 8H3M7 4 3 8l4 4" /></Icon>
);
export const IconX = (p: IconProps) => (
  <Icon {...p}><path d="m4 4 8 8M12 4l-8 8" /></Icon>
);
export const IconCheck = (p: IconProps) => (
  <Icon {...p}><path d="m3.25 8.25 3 3 6.5-6.5" /></Icon>
);
export const IconSun = (p: IconProps) => (
  <Icon {...p}><circle cx="8" cy="8" r="2.75" /><path d="M8 1.75v1.25M8 13v1.25M1.75 8H3M13 8h1.25M3.6 3.6l.9.9M11.5 11.5l.9.9M3.6 12.4l.9-.9M11.5 4.5l.9-.9" /></Icon>
);
export const IconMoon = (p: IconProps) => (
  <Icon {...p}><path d="M13.25 9.6A5.5 5.5 0 0 1 6.4 2.75a5.5 5.5 0 1 0 6.85 6.85z" /></Icon>
);
export const IconGrid = (p: IconProps) => (
  <Icon {...p}><rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" /><rect x="9" y="2.5" width="4.5" height="4.5" rx="1" /><rect x="2.5" y="9" width="4.5" height="4.5" rx="1" /><rect x="9" y="9" width="4.5" height="4.5" rx="1" /></Icon>
);
export const IconList = (p: IconProps) => (
  <Icon {...p}><path d="M5.5 4h8M5.5 8h8M5.5 12h8" /><path d="M2.5 4h.01M2.5 8h.01M2.5 12h.01" strokeWidth={2} /></Icon>
);
export const IconSort = (p: IconProps) => (
  <Icon {...p}><path d="M5 2.75v10.5M2.5 10.75 5 13.25l2.5-2.5M11 13.25V2.75M8.5 5.25 11 2.75l2.5 2.5" /></Icon>
);
export const IconInfo = (p: IconProps) => (
  <Icon {...p}><circle cx="8" cy="8" r="5.75" /><path d="M8 7.25V11M8 5h.01" /></Icon>
);
export const IconQuote = (p: IconProps) => (
  <Icon {...p}><path d="M3 9.5c0-3 1.5-4.75 3.5-5.25M3 9.5h2.75v3H3zM9.25 9.5c0-3 1.5-4.75 3.5-5.25M9.25 9.5H12v3H9.25z" /></Icon>
);
export const IconCopy = (p: IconProps) => (
  <Icon {...p}><rect x="5.25" y="5.25" width="8" height="8" rx="1.25" /><path d="M10.75 5.25V3.75c0-.55-.45-1-1-1h-6c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h1.5" /></Icon>
);
export const IconDownload = (p: IconProps) => (
  <Icon {...p}><path d="M8 2.75V10M5 7l3 3 3-3" /><path d="M2.75 10.5v1.25c0 .83.67 1.5 1.5 1.5h7.5c.83 0 1.5-.67 1.5-1.5V10.5" /></Icon>
);
export const IconMore = (p: IconProps) => (
  <Icon {...p} strokeWidth={2.2}><path d="M3.5 8h.01M8 8h.01M12.5 8h.01" /></Icon>
);
export const IconSend = (p: IconProps) => (
  <Icon {...p}><path d="M8 13V3M3.75 7.25 8 3l4.25 4.25" /></Icon>
);
export const IconPanel = (p: IconProps) => (
  <Icon {...p}><rect x="2.25" y="2.75" width="11.5" height="10.5" rx="1.5" /><path d="M9.75 2.75v10.5" /></Icon>
);
export const IconHighlighter = (p: IconProps) => (
  <Icon {...p}>
    <rect x="2.25" y="6" width="11.5" height="4" rx="1" fill="currentColor" fillOpacity={0.28} />
    <path d="M3 3.25h10M3 12.75h6.5" />
  </Icon>
);
export const IconPen = (p: IconProps) => (
  <Icon {...p}><path d="M2.75 13.25h3L13 6a2.12 2.12 0 0 0-3-3L2.75 10.25z" /><path d="m9 4 3 3" /></Icon>
);
export const IconRefresh = (p: IconProps) => (
  <Icon {...p}><path d="M13 3.5v3h-3" /><path d="M12.6 6.5A5 5 0 1 0 13 9" /></Icon>
);
export const IconColumns = (p: IconProps) => (
  <Icon {...p}><rect x="2.25" y="2.75" width="11.5" height="10.5" rx="1.5" /><path d="M8 2.75v10.5" /></Icon>
);
export const IconEye = (p: IconProps) => (
  <Icon {...p}><path d="M1.75 8S4 3.75 8 3.75 14.25 8 14.25 8 12 12.25 8 12.25 1.75 8 1.75 8z" /><circle cx="8" cy="8" r="1.9" /></Icon>
);
export const IconFolderPlus = (p: IconProps) => (
  <Icon {...p}><path d="M2.25 4.75c0-.55.45-1 1-1h3l1.5 1.5h5c.55 0 1 .45 1 1v5.5c0 .55-.45 1-1 1h-9.5c-.55 0-1-.45-1-1z" /><path d="M8 7.5v3.5M6.25 9.25h3.5" /></Icon>
);
export const IconLayers = (p: IconProps) => (
  <Icon {...p}><path d="m8 2.5 5.75 3L8 8.5l-5.75-3z" /><path d="m2.25 8.25 5.75 3 5.75-3M2.25 11 8 14l5.75-3" /></Icon>
);
export const IconUser = (p: IconProps) => (
  <Icon {...p}><circle cx="8" cy="5.5" r="2.5" /><path d="M3.25 13.25c.6-2.3 2.5-3.5 4.75-3.5s4.15 1.2 4.75 3.5" /></Icon>
);
export const IconLogo = ({ size = 18, className }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 20 20" className={className} aria-hidden>
    <rect x="1.5" y="1.5" width="17" height="17" rx="5" fill="var(--accent)" />
    <text x="10" y="14.6" textAnchor="middle" fontFamily="ui-serif, 'New York', Georgia, serif" fontSize="12.5" fontWeight="600" fill="var(--on-accent)">R</text>
  </svg>
);
