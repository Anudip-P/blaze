'use client';

import React from 'react';

interface FileIconProps {
  name: string;
  iconTheme?: 'material' | 'minimal';
}

export function FileIcon({ name, iconTheme = 'material' }: FileIconProps) {
  const lower = name.toLowerCase();
  const ext = lower.includes('.') ? lower.split('.').pop() ?? '' : '';

  if (iconTheme === 'minimal') {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
        <path d="M4 2.5h5.5L13 6v7.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1Z" stroke="currentColor" strokeOpacity="0.6" strokeWidth="1.2" />
      </svg>
    );
  }

  // Blaze Custom Studio & Editor Extensions (associated with Blaze logo)
  if (
    lower === '.blazerunner' ||
    ext === 'canvas' ||
    ext === 'kanban' ||
    ext === 'document' ||
    ext === 'erd' ||
    ext === 'api' ||
    ext === 'blazerunner'
  ) {
    const isRunner = lower === '.blazerunner' || ext === 'blazerunner';
    return (
      <img
        src="/applogoblaze_dark.png"
        alt={ext || 'blaze'}
        width={15}
        height={15}
        style={{
          display: 'block',
          objectFit: 'contain',
          borderRadius: isRunner ? 9999 : 4,
          flexShrink: 0,
        }}
      />
    );
  }

  // PDF (.pdf)
  if (ext === 'pdf') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <path d="M5 3.5h9l5 5V20a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 20V5A1.5 1.5 0 0 1 5.5 3.5Z" fill="#ef444422" stroke="#ef4444" strokeWidth="1.5" />
        <path d="M14 3.5V8.5H19" stroke="#ef4444" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M7.5 16v-4h1.6a1.3 1.3 0 0 1 0 2.6H7.5M12.5 12v4m0-4h1.3a1.8 1.8 0 0 1 0 3.6h-1.3" stroke="#ef4444" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  // Dart / Flutter
  if (ext === 'dart' || lower === 'pubspec.yaml' || lower === 'pubspec.lock') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <path d="M4.5 11.5L13 3l5.5 5.5-8.5 8.5L4.5 11.5Z" fill="#40C4FF" />
        <path d="M9.5 16.5L13 13l5.5 5.5H12L9.5 16.5Z" fill="#027DFD" />
        <path d="M7.5 14.5L10 17l3-3-2.5-2.5-3 3Z" fill="#01579B" />
      </svg>
    );
  }

  // TypeScript
  if (ext === 'ts' || ext === 'mts' || ext === 'cts') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <rect x="2" y="2" width="20" height="20" rx="3" fill="#3178C6" />
        <path d="M6.5 11.5h6M9.5 11.5v7.5M14.5 17.8c.7.5 1.7.8 2.6.8 1.2 0 1.9-.6 1.9-1.4 0-.8-.6-1.2-1.9-1.6-1.5-.5-2.4-1.2-2.4-2.5 0-1.4 1.1-2.4 2.8-2.4 1 0 1.8.2 2.4.6l-.5 1.4c-.5-.3-1.2-.5-1.9-.5-1 0-1.5.5-1.5 1.1 0 .7.6 1 1.9 1.5 1.6.6 2.4 1.3 2.4 2.7 0 1.4-1.1 2.6-3.1 2.6-1.1 0-2.2-.3-2.9-.8l.2-1.5Z" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  // TSX / JSX (React Atom)
  if (ext === 'tsx' || ext === 'jsx') {
    const color = ext === 'tsx' ? '#38BDF8' : '#61DAFB';
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <circle cx="12" cy="12" r="2.1" fill={color} />
        <ellipse cx="12" cy="12" rx="9.5" ry="3.8" stroke={color} strokeWidth="1.5" />
        <ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(60 12 12)" stroke={color} strokeWidth="1.5" />
        <ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(120 12 12)" stroke={color} strokeWidth="1.5" />
      </svg>
    );
  }

  // JavaScript
  if (ext === 'js' || ext === 'mjs' || ext === 'cjs') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <rect x="2" y="2" width="20" height="20" rx="3" fill="#F7DF1E" />
        <path d="M11.5 11v6.2c0 1.5-.8 2.3-2.1 2.3-.9 0-1.6-.4-2-.9M14.5 17.7c.6.5 1.5.8 2.4.8 1.1 0 1.8-.5 1.8-1.3 0-.8-.6-1.2-1.8-1.6-1.4-.5-2.2-1.1-2.2-2.3 0-1.3 1-2.2 2.6-2.2.9 0 1.6.2 2.1.5" stroke="#18181B" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }

  // C / C++
  if (ext === 'c' || ext === 'h' || ext === 'cpp' || ext === 'cc' || ext === 'cxx' || ext === 'hpp') {
    const isCpp = ext === 'cpp' || ext === 'cc' || ext === 'cxx' || ext === 'hpp';
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <path d="M12 2L20.66 7v10L12 22l-8.66-5V7L12 2Z" fill={isCpp ? '#00599C' : '#2563EB'} />
        <path d="M14.8 14.5A4.2 4.2 0 1 1 14.8 9.5" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" />
        {isCpp && (
          <path d="M16.2 12h3M17.7 10.5v3" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
        )}
      </svg>
    );
  }

  // Python
  if (ext === 'py') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <path d="M12 3c-4 0-3.8 1.8-3.8 1.8v2h3.9v.7H6.6S4 7.2 4 11.1c0 3.9 2.3 3.8 2.3 3.8h1.4v-2s-.1-2.3 2.2-2.3h3.9s2.1 0 2.1-2V5.1S16.2 3 12 3Z" fill="#3776AB" />
        <path d="M12 21c4 0 3.8-1.8 3.8-1.8v-2h-3.9v-.7h5.5S20 16.8 20 12.9c0-3.9-2.3-3.8-2.3-3.8h-1.4v2s.1 2.3-2.2 2.3h-3.9s-2.1 0-2.1 2v3.5S7.8 21 12 21Z" fill="#FFD43B" />
      </svg>
    );
  }

  // Rust
  if (ext === 'rs') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <circle cx="12" cy="12" r="8" stroke="#F97316" strokeWidth="2.2" strokeDasharray="3 2" />
        <path d="M9 15.5V8.5h3.5a2 2 0 0 1 0 4H9m3 0l2.8 3" stroke="#F97316" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  // Go
  if (ext === 'go') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <rect x="2" y="6" width="20" height="12" rx="6" fill="#00ADD8" />
        <path d="M9.5 10.5a2.2 2.2 0 1 0 1.8 3.4H9.8M15.8 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }

  // HTML
  if (ext === 'html' || ext === 'htm') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <path d="M4 3h16l-1.5 16L12 21l-6.5-2L4 3Z" fill="#E34F26" />
        <path d="M10 9l-3 3 3 3M14 9l3 3-3 3" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  // CSS / SCSS
  if (ext === 'css' || ext === 'scss') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <path d="M4 3h16l-1.5 16L12 21l-6.5-2L4 3Z" fill="#264DE4" />
        <path d="M8 8.5h8l-.5 4.5-3.5 1.5-3.5-1.5-.2-1.5" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  // JSON / JSONC
  if (ext === 'json' || ext === 'jsonc') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <path d="M8 5c-1.5 0-2 .8-2 2v3c0 1-1 2-2 2 1 0 2 1 2 2v3c0 1.2.5 2 2 2M16 5c1.5 0 2 .8 2 2v3c0 1 1 2 2 2-1 0-2 1-2 2v3c0 1.2-.5 2-2 2" stroke="#FACC15" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  // Markdown
  if (ext === 'md' || ext === 'mdx') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <rect x="2" y="4" width="20" height="16" rx="2.5" stroke="#60A5FA" strokeWidth="1.8" />
        <path d="M6 15V9l3 3.5L12 9v6M16.5 9v6m0 0l-2-2m2 2l2-2" stroke="#60A5FA" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  // YAML / TOML / Config
  if (ext === 'yaml' || ext === 'yml' || ext === 'toml' || ext === 'env' || lower.startsWith('.env')) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <circle cx="12" cy="12" r="3" stroke="#EC4899" strokeWidth="2" />
        <path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" stroke="#EC4899" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }

  // Git files
  if (lower.startsWith('.git')) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <circle cx="7" cy="6" r="2.3" stroke="#F05032" strokeWidth="1.8" />
        <circle cx="7" cy="18" r="2.3" stroke="#F05032" strokeWidth="1.8" />
        <circle cx="17" cy="10" r="2.3" stroke="#F05032" strokeWidth="1.8" />
        <path d="M7 8.5v7M7 15c0-3 10-1 10-2.7" stroke="#F05032" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }

  // Shell
  if (ext === 'sh' || ext === 'bash' || ext === 'zsh' || ext === 'ps1') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <rect x="2" y="4" width="20" height="16" rx="3" stroke="#22C55E" strokeWidth="1.8" />
        <path d="M7 9l3.5 3L7 15M12.5 15h4.5" stroke="#22C55E" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  // SQL
  if (ext === 'sql') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <ellipse cx="12" cy="6.5" rx="7" ry="2.8" stroke="#38BDF8" strokeWidth="1.7" />
        <path d="M5 6.5v11c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-11M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8" stroke="#38BDF8" strokeWidth="1.7" />
      </svg>
    );
  }

  // Images
  if (['png', 'jpg', 'jpeg', 'svg', 'webp', 'ico', 'gif'].includes(ext)) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
        <rect x="3" y="4" width="18" height="16" rx="2.5" stroke="#34D399" strokeWidth="1.7" />
        <circle cx="8.5" cy="9.5" r="1.5" fill="#34D399" />
        <path d="M4.5 18l5-5 3.5 3.5 2.5-2.5 4 4" stroke="#34D399" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  // Default file icon
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
      <path d="M6 3h8l5 5v12a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20V4.5A1.5 1.5 0 0 1 6 3Z" stroke="#9CA3AF" strokeWidth="1.6" />
      <path d="M14 3v5h5" stroke="#9CA3AF" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}
