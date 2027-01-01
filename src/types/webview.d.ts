import type React from 'react';

declare module 'react' {
  interface WebViewHTMLAttributes<T> extends HTMLAttributes<T> {
    partition?: string;
    useragent?: string;
  }
}
