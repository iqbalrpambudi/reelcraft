// webpack's import.meta.webpackContext (the Remotion bundler is webpack), used by elements/Custom.tsx
interface ImportMeta {
  webpackContext(request: string, options: { recursive?: boolean; regExp?: RegExp }): {
    keys(): string[];
    (id: string): unknown;
  };
}
