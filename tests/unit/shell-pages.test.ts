import { describe, expect, it } from "vitest"
import { SHELL_PAGES } from "@/lib/offline/shell-pages"

describe("SHELL_PAGES", () => {
  it("lists the pages served from the precache", () => {
    expect(SHELL_PAGES).toEqual(["/dashboard", "/match-scout", "/pit-scout", "/login", "/~offline"])
  })
})
