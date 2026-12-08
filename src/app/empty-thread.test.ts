import type { ComposerSelection } from "@get-bb/plugin-sdk/app"
import { describe, expect, onTestFinished, test, vi } from "vitest"

import {
  completeEmptyThread,
  createPendingThread,
  type EmptyThreadSdk,
  PLACEHOLDER_PROMPT,
} from "./empty-thread"

const PLUGIN_ID = "empty-thread"

/** A fake SDK, by default with a project checked out at /repo on host_a, whose calls the tests inspect. */
function createSdk({
  projectSources = [{ hostId: "host_a", path: "/repo", isDefault: true }],
  environmentsAtPath = [] as { id: string }[],
  environmentStatuses = ["ready"] as (string | Error)[],
  queuedMessages = [] as {
    id: string
    originPluginId: string | null
    state: string
    content: { type: "text"; text: string }[]
  }[],
  spawnError = null as Error | null,
  updateError = null as Error | null,
  deleteError = null as Error | null,
} = {}) {
  const statuses = [...environmentStatuses]
  const sdk = {
    environments: {
      delete: vi.fn(async () => {
        if (deleteError !== null) throw deleteError
        return { ok: true, progress: "complete" }
      }),
      experimental_create: vi.fn(async () => ({ id: "env_created" })),
      get: vi.fn(async () => {
        const status = statuses.length > 1 ? statuses.shift() : statuses[0]
        if (status instanceof Error) throw status
        return { status, statusMessage: status === "error" ? "Setup failed" : null }
      }),
      list: vi.fn(async () => environmentsAtPath),
    },
    projects: {
      get: vi.fn(async () => ({ sources: projectSources })),
    },
    threads: {
      spawn: vi.fn(async () => {
        if (spawnError !== null) throw spawnError
        return { id: "thr_new" }
      }),
      update: vi.fn(async () => {
        if (updateError !== null) throw updateError
        return {}
      }),
      queuedMessages: {
        delete: vi.fn(async () => ({ ok: true })),
        list: vi.fn(async () => queuedMessages),
      },
    },
  }
  return sdk as typeof sdk & EmptyThreadSdk
}

function select(environment: NonNullable<ComposerSelection["environment"]>): ComposerSelection {
  return {
    projectId: "proj_a",
    environment,
    providerId: "claude-code",
    model: "opus",
    reasoningLevel: "high",
  }
}

const checkout = select({ type: "provider", environmentProviderId: "project-checkout", inputs: {} })
const worktree = select({
  type: "provider",
  environmentProviderId: "git-worktree",
  inputs: { branch: { kind: "default" } },
  machine: { type: "existing", hostId: "host_a" },
})

describe("createPendingThread", () => {
  test("holds the thread with a placeholder scheduled for 2999", async () => {
    const sdk = createSdk()
    await createPendingThread(sdk, select({ type: "reuse", environmentId: "env_old" }))
    expect(sdk.threads.spawn).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "proj_a",
        environment: { type: "reuse", environmentId: "env_old" },
        providerId: "claude-code",
        model: "opus",
        prompt: PLACEHOLDER_PROMPT,
        sendAt: Date.UTC(2999, 0, 1),
      }),
    )
    expect(sdk.environments.experimental_create).not.toHaveBeenCalled()
  })

  test("joins the environment of the project checkout", async () => {
    const sdk = createSdk({ environmentsAtPath: [{ id: "env_checkout" }] })
    await createPendingThread(sdk, checkout)
    expect(sdk.environments.list).toHaveBeenCalledWith(
      expect.objectContaining({
        hostId: "host_a",
        environmentProviderId: "project-checkout",
        path: "/repo",
        status: "ready",
      }),
    )
    expect(sdk.environments.experimental_create).not.toHaveBeenCalled()
    expect(sdk.threads.spawn).toHaveBeenCalledWith(
      expect.objectContaining({ environment: { type: "reuse", environmentId: "env_checkout" } }),
    )
  })

  test("joins the environment of the first checkout of a project without a default one", async () => {
    const sdk = createSdk({
      projectSources: [
        { hostId: "host_a", path: "/repo", isDefault: false },
        { hostId: "host_b", path: "/other/repo", isDefault: false },
      ],
      environmentsAtPath: [{ id: "env_checkout" }],
    })
    await createPendingThread(sdk, checkout)
    expect(sdk.environments.list).toHaveBeenCalledWith(
      expect.objectContaining({ hostId: "host_a", path: "/repo" }),
    )
    expect(sdk.environments.experimental_create).not.toHaveBeenCalled()
  })

  test("creates a project checkout environment that does not exist yet", async () => {
    const sdk = createSdk()
    await createPendingThread(sdk, checkout)
    expect(sdk.environments.experimental_create).toHaveBeenCalledWith({
      projectId: "proj_a",
      hostId: undefined,
      provider: { id: "project-checkout", inputs: {} },
      hold: "user",
    })
  })

  test("refuses to switch the branch of a project checkout in use", async () => {
    const sdk = createSdk({ environmentsAtPath: [{ id: "env_checkout" }] })
    const selection = select({
      type: "provider",
      environmentProviderId: "project-checkout",
      inputs: { branch: { kind: "existing", name: "feature" } },
    })
    await expect(createPendingThread(sdk, selection)).rejects.toThrow("cannot switch the branch")
    expect(sdk.environments.experimental_create).not.toHaveBeenCalled()
    expect(sdk.threads.spawn).not.toHaveBeenCalled()
  })

  test("joins the environment of an existing worktree", async () => {
    const sdk = createSdk({ environmentsAtPath: [{ id: "env_worktree" }] })
    const selection = select({
      type: "provider",
      environmentProviderId: "git-worktree",
      inputs: { kind: "existing", path: "/worktrees/feature" },
      machine: { type: "existing", hostId: "host_a" },
    })
    await createPendingThread(sdk, selection)
    expect(sdk.environments.list).toHaveBeenCalledWith(
      expect.objectContaining({
        hostId: "host_a",
        environmentProviderId: "git-worktree",
        path: "/worktrees/feature",
      }),
    )
    expect(sdk.environments.experimental_create).not.toHaveBeenCalled()
    expect(sdk.threads.spawn).toHaveBeenCalledWith(
      expect.objectContaining({ environment: { type: "reuse", environmentId: "env_worktree" } }),
    )
  })

  test("passes the path inputs of another provider through to environment creation", async () => {
    const sdk = createSdk({ environmentsAtPath: [{ id: "env_foreign" }] })
    const inputs = { target: "path", path: "/worktrees/feature" }
    await createPendingThread(
      sdk,
      select({ type: "provider", environmentProviderId: "flexible-worktrees", inputs }),
    )
    expect(sdk.environments.list).not.toHaveBeenCalled()
    expect(sdk.environments.experimental_create).toHaveBeenCalledWith(
      expect.objectContaining({ provider: { id: "flexible-worktrees", inputs } }),
    )
  })

  test("creates a worktree and spawns the thread once it is ready", async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const sdk = createSdk({ environmentStatuses: ["creating", "provisioning", "ready"] })
    sdk.threads.spawn.mockImplementationOnce(async () => {
      expect(sdk.environments.get).toHaveBeenCalledTimes(3)
      return { id: "thr_new" }
    })
    await Promise.all([createPendingThread(sdk, worktree), vi.runAllTimersAsync()])
    expect(sdk.environments.list).not.toHaveBeenCalled()
    expect(sdk.environments.experimental_create).toHaveBeenCalledWith({
      projectId: "proj_a",
      hostId: "host_a",
      provider: { id: "git-worktree", inputs: { branch: { kind: "default" } } },
      hold: "user",
    })
    expect(sdk.threads.spawn).toHaveBeenCalledWith(
      expect.objectContaining({ environment: { type: "reuse", environmentId: "env_created" } }),
    )
  })

  test("deletes a created environment that fails to set up", async () => {
    const sdk = createSdk({ environmentStatuses: ["error"] })
    await expect(createPendingThread(sdk, worktree)).rejects.toThrow("Setup failed")
    expect(sdk.threads.spawn).not.toHaveBeenCalled()
    expect(sdk.environments.delete).toHaveBeenCalledWith({ environmentId: "env_created" })
  })

  test("keeps a created environment whose status cannot be read", async () => {
    const sdk = createSdk({ environmentStatuses: [new Error("Network down")] })
    await expect(createPendingThread(sdk, worktree)).rejects.toThrow(/env_created.*Network down/)
    expect(sdk.environments.delete).not.toHaveBeenCalled()
    expect(sdk.threads.spawn).not.toHaveBeenCalled()
  })

  test("deletes a created environment when the thread cannot be created", async () => {
    const sdk = createSdk({ spawnError: new Error("Spawn failed") })
    await expect(createPendingThread(sdk, worktree)).rejects.toThrow("Spawn failed")
    expect(sdk.environments.delete).toHaveBeenCalledWith({ environmentId: "env_created" })
  })

  test("names a created environment that cannot be deleted", async () => {
    const sdk = createSdk({
      spawnError: new Error("Spawn failed"),
      deleteError: new Error("Delete failed"),
    })
    await expect(createPendingThread(sdk, worktree)).rejects.toThrow(
      /Spawn failed.*env_created.*Delete failed/,
    )
  })

  test("names a created environment that bb deletes in the background", async () => {
    const sdk = createSdk({ spawnError: new Error("Spawn failed") })
    sdk.environments.delete.mockResolvedValueOnce({ ok: true, progress: "in-progress" })
    await expect(createPendingThread(sdk, worktree)).rejects.toThrow(/Spawn failed.*env_created/)
  })

  test("keeps an existing environment when the thread cannot be created", async () => {
    const sdk = createSdk({ spawnError: new Error("Spawn failed") })
    await expect(
      createPendingThread(sdk, select({ type: "reuse", environmentId: "env_old" })),
    ).rejects.toThrow()
    expect(sdk.environments.delete).not.toHaveBeenCalled()
  })

  test("refuses to create a thread without a project", async () => {
    const sdk = createSdk()
    await expect(createPendingThread(sdk, { ...checkout, projectId: undefined })).rejects.toThrow(
      "Choose a project",
    )
    expect(sdk.projects.get).not.toHaveBeenCalled()
    expect(sdk.threads.spawn).not.toHaveBeenCalled()
  })

  test("refuses a new machine", async () => {
    const sdk = createSdk()
    const selection = select({
      type: "provider",
      environmentProviderId: "git-worktree",
      inputs: null,
      machine: { type: "new", machineProviderId: "cloud", inputs: null },
    })
    await expect(createPendingThread(sdk, selection)).rejects.toThrow("new machine")
    expect(sdk.environments.experimental_create).not.toHaveBeenCalled()
  })
})

describe("completeEmptyThread", () => {
  const placeholder = {
    id: "qmsg_placeholder",
    originPluginId: PLUGIN_ID,
    state: "scheduled",
    content: [{ type: "text" as const, text: PLACEHOLDER_PROMPT }],
  }

  test("stores the model and removes the placeholder", async () => {
    const sdk = createSdk({ queuedMessages: [placeholder] })
    await completeEmptyThread(sdk, PLUGIN_ID, "thr_new", worktree)
    expect(sdk.threads.update).toHaveBeenCalledWith({
      threadId: "thr_new",
      model: "opus",
      reasoningLevel: "high",
    })
    expect(sdk.threads.queuedMessages.delete).toHaveBeenCalledWith({
      threadId: "thr_new",
      queuedMessageId: "qmsg_placeholder",
    })
  })

  test("keeps the placeholder when the model cannot be stored", async () => {
    const sdk = createSdk({
      queuedMessages: [placeholder],
      updateError: new Error("Update failed"),
    })
    await expect(completeEmptyThread(sdk, PLUGIN_ID, "thr_new", worktree)).rejects.toThrow(
      "Update failed",
    )
    expect(sdk.threads.queuedMessages.delete).not.toHaveBeenCalled()
  })

  // A rescheduled placeholder may become due for dispatch, so the plugin removes it in any undispatched state.
  test.each(["queued", "waiting"])("removes a placeholder that is %s", async state => {
    const sdk = createSdk({ queuedMessages: [{ ...placeholder, state }] })
    await completeEmptyThread(sdk, PLUGIN_ID, "thr_new", worktree)
    expect(sdk.threads.queuedMessages.delete).toHaveBeenCalledWith({
      threadId: "thr_new",
      queuedMessageId: "qmsg_placeholder",
    })
  })

  test("leaves a placeholder that is dispatching", async () => {
    const sdk = createSdk({ queuedMessages: [{ ...placeholder, state: "claimed" }] })
    await expect(completeEmptyThread(sdk, PLUGIN_ID, "thr_new", worktree)).rejects.toThrow(
      "claimed",
    )
    expect(sdk.threads.queuedMessages.delete).not.toHaveBeenCalled()
  })

  test("keeps a queued message of the user", async () => {
    const sdk = createSdk({ queuedMessages: [{ ...placeholder, originPluginId: null }] })
    await expect(completeEmptyThread(sdk, PLUGIN_ID, "thr_new", worktree)).rejects.toThrow(
      "found 0",
    )
    expect(sdk.threads.queuedMessages.delete).not.toHaveBeenCalled()
  })

  test("keeps a message of the plugin with another text", async () => {
    const sdk = createSdk({
      queuedMessages: [{ ...placeholder, content: [{ type: "text", text: "Run the tests" }] }],
    })
    await expect(completeEmptyThread(sdk, PLUGIN_ID, "thr_new", worktree)).rejects.toThrow(
      "found 0",
    )
    expect(sdk.threads.queuedMessages.delete).not.toHaveBeenCalled()
  })

  test("leaves several placeholders in the queue", async () => {
    const sdk = createSdk({
      queuedMessages: [placeholder, { ...placeholder, id: "qmsg_other" }],
    })
    await expect(completeEmptyThread(sdk, PLUGIN_ID, "thr_new", worktree)).rejects.toThrow(
      "found 2",
    )
    expect(sdk.threads.queuedMessages.delete).not.toHaveBeenCalled()
  })
})
