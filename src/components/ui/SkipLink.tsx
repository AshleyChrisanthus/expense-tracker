import React from 'react';

export const SkipLink: React.FC = () => (
  <a
    href="#main-content"
    className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] apple-btn apple-btn-primary shadow-xl"
  >
    Skip to main content
  </a>
);
