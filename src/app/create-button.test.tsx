import type { ComposerSelection } from "@get-bb/plugin-sdk/app"
import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { assert, expect, test, vi } from "vitest"

import { CreateButton } from "./create-button"

const composer = vi.hoisted(() => ({
  isSubmitting: false,
  selection: null as ComposerSelection | null,
}))

vi.mock("@get-bb/plugin-sdk/app", () => ({
  experimental_Icon: () => null,
  experimental_showErrorToast: () => {},
  experimental_usePluginId: () => "empty-thread",
  useBbNavigate: () => ({ toThread: () => {} }),
  useComposer: () => composer,
  useSdk: () => ({}),
}))

// Radix's tooltip needs bb's tooltip provider, which the test does not render.
vi.mock("./with-tooltip", () => ({
  WithTooltip: ({ children }: { children: ReactNode }) => children,
}))

const environment = { type: "reuse", environmentId: "env_a" } as const

function isDisabled(selection: ComposerSelection): boolean {
  composer.selection = selection
  const button = /<button\b[^>]*>/.exec(renderToStaticMarkup(<CreateButton />))?.[0]
  assert.isDefined(button)
  // The button's own attribute, not `data-disabled` or another that leaves it clickable.
  return /\sdisabled=""(?=[\s>])/.test(button)
}

test("enables the button for a selection with a project, an environment, and a model", () => {
  expect(isDisabled({ projectId: "proj_a", environment, model: "opus" })).toBe(false)
})

test("disables the button for a selection without a model", () => {
  expect(isDisabled({ projectId: "proj_a", environment })).toBe(true)
})
