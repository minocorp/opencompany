import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';

export const repository = 'https://github.com/minocorp/opencompany';

export const layout: BaseLayoutProps = {
  nav: {
    title: (
      <>
        <img src="/icon.svg" alt="" className="size-6" />
        <span className="font-semibold">opencompany</span>
      </>
    ),
  },
  githubUrl: repository,
};
