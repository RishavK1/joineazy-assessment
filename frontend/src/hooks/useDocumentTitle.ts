import { useEffect } from 'react';

export const SITE_NAME = 'Joineazy Assignment Desk';

/** Sets the document title as "<page> | Joineazy Assignment Desk". */
export function useDocumentTitle(title: string | null | undefined): void {
  useEffect(() => {
    document.title = title ? `${title} | ${SITE_NAME}` : SITE_NAME;
  }, [title]);
}
