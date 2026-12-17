import { createSerwistRoute } from "@serwist/turbopack"
import { SHELL_PAGES } from "@/lib/offline/shell-pages"

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } =
  createSerwistRoute({
    swSrc: "app/sw.ts",
    useNativeEsbuild: true,
    additionalPrecacheEntries: SHELL_PAGES.map((url) => ({
      url,
      revision: process.env.NEXT_PUBLIC_BUILD_ID!,
    })),
  })
