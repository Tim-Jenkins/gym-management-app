"use client";

import { captureException } from "@sentry/nextjs";

export default function GlobalError({ error, retry }: { readonly error: unknown; readonly retry: () => void }) {
  return (
    <html
      lang="en"
      ref={() => {
        captureException(error);
      }}
    >
      <body>
        <title>Something went wrong</title>
        <h1>Something went wrong</h1>
        <p>The page couldn&apos;t be shown. Try again, and if it keeps happening, tell the gym&apos;s staff.</p>
        <button type="button" onClick={retry}>
          Try again
        </button>
      </body>
    </html>
  );
}
