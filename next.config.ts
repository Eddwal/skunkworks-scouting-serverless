import type { NextConfig } from "next"
import { withSerwist } from "@serwist/turbopack"

// One ID per build: Next's build ID and the service worker precache revision.
// Next evaluates this file in several processes, so the first evaluation stores
// the ID in the environment for the others to inherit.
process.env.BUILD_ID_OVERRIDE ??= crypto.randomUUID()
const buildId = process.env.BUILD_ID_OVERRIDE

const nextConfig: NextConfig = {
  allowedDevOrigins: ["Eddys-MacBook-Pro.local"],
  turbopack: {},
  generateBuildId: async () => buildId,
  env: { NEXT_PUBLIC_BUILD_ID: buildId },
}

export default withSerwist(nextConfig)
