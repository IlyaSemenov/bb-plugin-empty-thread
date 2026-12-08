// Creating a thread without starting an agent turn.
//
// `threads.spawn` creates a thread only together with its first message, so the thread starts with a placeholder message scheduled so far ahead that it never dispatches, and the plugin deletes the placeholder from the queue right after.
// bb provisions a thread's environment and stores its model only when its first message dispatches, so the environment is created beforehand and the thread joins it, and the model is stored on the thread before the placeholder goes.

import type { ComposerSelection, PluginBrowserBbSdk } from "@get-bb/plugin-sdk/app"

import { isSelectionComplete } from "./composer-selection"

/** The parts of bb's SDK that creating an empty thread uses. */
export type EmptyThreadSdk = {
  environments: Pick<
    PluginBrowserBbSdk["environments"],
    "delete" | "experimental_create" | "get" | "list"
  >
  projects: Pick<PluginBrowserBbSdk["projects"], "get">
  threads: Pick<PluginBrowserBbSdk["threads"], "spawn" | "update"> & {
    queuedMessages: Pick<PluginBrowserBbSdk["threads"]["queuedMessages"], "delete" | "list">
  }
}

type EnvironmentSelection = NonNullable<ComposerSelection["environment"]>

type ProjectSource = Awaited<ReturnType<EmptyThreadSdk["projects"]["get"]>>["sources"][number]

type QueuedMessage = Awaited<
  ReturnType<EmptyThreadSdk["threads"]["queuedMessages"]["list"]>
>[number]

/** The environment a new thread joins, and whether it was created for that thread. */
type ThreadEnvironment = { id: string; created: boolean }

/** The text of the placeholder message, which bb shows as the thread's title until it names the thread after its first turn. */
export const PLACEHOLDER_PROMPT = "Empty thread"

/** When the placeholder message would dispatch: a time that never comes, so that no agent turn starts even if removing it fails. */
const PLACEHOLDER_SEND_AT = Date.UTC(2999, 0, 1)

const PROJECT_CHECKOUT_PROVIDER_ID = "project-checkout"
const WORKTREE_PROVIDER_ID = "git-worktree"

/** How often to check whether a created environment is ready. */
const ENVIRONMENT_POLL_MS = 500

/** Queued message states before bb dispatches the message. */
const UNDISPATCHED_STATES = new Set(["scheduled", "queued", "waiting"])

/**
 * Creates a pending thread with the project, environment, provider, and model of `selection`, held by a placeholder message that never dispatches.
 *
 * Asks bb to delete an environment created for the thread when the environment fails or the thread cannot be created, but never one still being set up, and names the environment in the error unless bb deleted it at once.
 * Rejects with a message safe to show to the user.
 */
export async function createPendingThread(
  sdk: EmptyThreadSdk,
  selection: ComposerSelection | null,
): Promise<string> {
  if (!isSelectionComplete(selection)) {
    throw new Error("Choose a project, an environment, and a model first.")
  }
  const { projectId, environment: environmentSelection, model } = selection
  const environment = await resolveEnvironment(sdk, projectId, environmentSelection)
  // bb refuses a thread that joins an environment still being set up.
  if (environment.created) await waitUntilReady(sdk, environment.id)
  try {
    const thread = await sdk.threads.spawn({
      projectId,
      environment: { type: "reuse", environmentId: environment.id },
      providerId: selection.providerId,
      model,
      reasoningLevel: selection.reasoningLevel,
      serviceTier: selection.serviceTier,
      permissionMode: selection.permissionMode,
      prompt: PLACEHOLDER_PROMPT,
      sendAt: PLACEHOLDER_SEND_AT,
    })
    return thread.id
  } catch (error) {
    if (environment.created) throw await discardEnvironment(sdk, environment.id, error)
    throw error
  }
}

/**
 * Makes a thread that `createPendingThread` created ready for its first message: stores the model and reasoning level of `selection` on the thread, which its first message otherwise fails without, and deletes the placeholder message.
 *
 * Deletes a message only when the thread's queue holds exactly one placeholder, as `isPlaceholder` recognizes it, and it has not dispatched; rejects otherwise, leaving the queue as it is.
 */
export async function completeEmptyThread(
  sdk: EmptyThreadSdk,
  pluginId: string,
  threadId: string,
  selection: ComposerSelection | null,
): Promise<void> {
  await sdk.threads.update({
    threadId,
    model: selection?.model,
    reasoningLevel: selection?.reasoningLevel,
  })
  const messages = await sdk.threads.queuedMessages.list({ threadId })
  const placeholders = messages.filter(message => isPlaceholder(message, pluginId))
  const placeholder = placeholders[0]
  if (placeholders.length !== 1 || placeholder === undefined) {
    throw new Error(`Expected one placeholder message in the queue, found ${placeholders.length}.`)
  }
  if (!UNDISPATCHED_STATES.has(placeholder.state)) {
    throw new Error(`The placeholder message is ${placeholder.state}, not waiting in the queue.`)
  }
  await sdk.threads.queuedMessages.delete({ threadId, queuedMessageId: placeholder.id })
}

/** Whether a queued message is the placeholder of an empty thread: a message of the plugin that holds the placeholder's text and nothing else. */
function isPlaceholder(message: QueuedMessage, pluginId: string): boolean {
  const [part, ...otherParts] = message.content
  return (
    message.originPluginId === pluginId &&
    otherParts.length === 0 &&
    part?.type === "text" &&
    part.text === PLACEHOLDER_PROMPT
  )
}

/**
 * Resolves once the created environment is ready.
 *
 * Asks bb to delete the environment and rejects with its status message when it fails, and rejects naming the environment, which it keeps, when its status cannot be read.
 */
async function waitUntilReady(sdk: EmptyThreadSdk, environmentId: string): Promise<void> {
  for (;;) {
    let environment
    try {
      environment = await sdk.environments.get({ environmentId })
    } catch (error) {
      // Deleting an environment that is still being set up blocks its cleanup.
      throw new Error(
        `Could not check whether environment ${environmentId} is ready: ${toMessage(error)}`,
      )
    }
    switch (environment.status) {
      case "ready":
        return
      case "error":
      case "destroyed":
        throw await discardEnvironment(
          sdk,
          environmentId,
          new Error(environment.statusMessage ?? `The environment is ${environment.status}.`),
        )
      case "creating":
      case "provisioning":
        // No time limit: one could give up on a healthy environment before it is ready.
        await new Promise(resolve => setTimeout(resolve, ENVIRONMENT_POLL_MS))
    }
  }
}

/** Asks bb to delete an environment created for a thread that cannot use it, and returns the error to report: `error`, naming the environment unless bb deleted it at once. */
async function discardEnvironment(
  sdk: EmptyThreadSdk,
  environmentId: string,
  error: unknown,
): Promise<Error> {
  try {
    const { progress } = await sdk.environments.delete({ environmentId })
    if (progress === "complete") return error instanceof Error ? error : new Error(toMessage(error))
    return new Error(`${toMessage(error)} bb is deleting environment ${environmentId}.`)
  } catch (deleteError) {
    return new Error(
      `${toMessage(error)} Deleting environment ${environmentId} failed: ${toMessage(deleteError)}`,
    )
  }
}

/** Finds or creates the environment that the composer's environment selection stands for. */
async function resolveEnvironment(
  sdk: EmptyThreadSdk,
  projectId: string,
  selection: EnvironmentSelection,
): Promise<ThreadEnvironment> {
  switch (selection.type) {
    case "reuse":
      return { id: selection.environmentId, created: false }
    case "provider": {
      if (selection.machine?.type === "new") {
        throw new Error(
          "An empty thread cannot start on a new machine. Choose an existing machine.",
        )
      }
      const hostId = selection.machine?.hostId
      const provider = { id: selection.environmentProviderId, inputs: selection.inputs }
      const existing = await findEnvironmentAtPath(sdk, projectId, hostId, provider)
      if (existing !== null) return { id: existing, created: false }
      // bb creates an environment before any thread only with a hold, and only a user hold lets a thread join it.
      const created = await sdk.environments.experimental_create({
        projectId,
        hostId,
        provider,
        hold: "user",
      })
      return { id: created.id, created: true }
    }
    default:
      throw new Error(
        "An empty thread cannot start in this environment. Choose a project checkout, a worktree, or an existing environment.",
      )
  }
}

/**
 * Finds the ready environment of the same provider at the path that `provider` selects, the project checkout or an existing worktree, for a new thread to join.
 *
 * Returns null for a selection of no existing path, such as a new worktree, and when no environment of the provider holds the path yet; other providers decide about their paths when bb creates the environment.
 * Rejects when it finds the environment of a project checkout to switch to a branch, since bb creates an environment before a thread only on a path that no environment holds.
 */
async function findEnvironmentAtPath(
  sdk: EmptyThreadSdk,
  projectId: string,
  hostId: string | undefined,
  provider: { id: string; inputs: unknown },
): Promise<string | null> {
  const inputs = isRecord(provider.inputs) ? provider.inputs : {}
  const isCheckout = provider.id === PROJECT_CHECKOUT_PROVIDER_ID
  const isExistingWorktree = provider.id === WORKTREE_PROVIDER_ID && inputs.kind === "existing"
  if (!isCheckout && !isExistingWorktree) return null
  const project = await sdk.projects.get({ projectId })
  const source = findProjectSource(project.sources, hostId)
  if (source === undefined) return null
  const path = typeof inputs.path === "string" ? inputs.path : source.path
  const [environment] = await sdk.environments.list({
    projectId,
    hostId: source.hostId,
    environmentProviderId: provider.id,
    path,
    status: "ready",
    limit: 1,
  })
  if (environment === undefined) return null
  if (isCheckout && inputs.branch !== undefined) {
    throw new Error(
      "An empty thread cannot switch the branch of a project checkout that bb already uses. Keep the current branch, or choose a worktree.",
    )
  }
  return environment.id
}

/** Finds the project's checkout on the machine that the composer selects: the one on `hostId`, or, with no machine selected, the one where bb creates the environment. */
function findProjectSource(
  sources: ProjectSource[],
  hostId: string | undefined,
): ProjectSource | undefined {
  if (hostId !== undefined) return sources.find(source => source.hostId === hostId)
  // bb falls back to the first checkout when the project has no default one.
  return sources.find(source => source.isDefault) ?? sources[0]
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
