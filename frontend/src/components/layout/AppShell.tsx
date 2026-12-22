import { Outlet } from 'react-router-dom';
import { Masthead } from './Masthead';
import { SkipLink } from './SkipLink';

/** Authenticated shell: skip link, masthead and the centred content column. */
export function AppShell() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <Masthead />
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 focus:outline-none sm:px-6 sm:py-8 lg:px-8"
      >
        <Outlet />
      </main>
    </div>
  );
}
