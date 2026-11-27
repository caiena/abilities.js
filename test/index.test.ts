import { expect, test } from "vite-plus/test"
import { fn } from "../lib/index.ts"

test("fn", () => {
  expect(fn()).toBe("Hello, Vite+!")
})
