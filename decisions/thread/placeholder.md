# Holding the placeholder message

`threads.spawn` creates a thread only together with its first message, so an empty thread starts with a placeholder message that must never reach the agent, and the plugin deletes it from the queue right after creating the thread.

## Chosen design

The plugin spawns the thread with the placeholder scheduled for 2999 (`sendAt`), and deletes it only when the queue holds exactly one message of the plugin with the placeholder's text and that message has not dispatched.

```ts
const thread = await sdk.threads.spawn({
  projectId,
  environment: { type: "reuse", environmentId }, // ready before the thread, see created-first.md
  model,
  prompt: "Empty thread",
  sendAt: Date.UTC(2999, 0, 1),
})
```

The schedule holds the message on bb's own clock: it holds whether or not the plugin runs, and if the deletion fails, the message stays in the queue, where the user can delete it.

The placeholder's text, "Empty thread", is what bb shows as the thread's title until it names the thread after its first turn.

## Alternatives

- **A `message.dispatch` hook that answers `wait` for the plugin's messages, as bb's Drafts plugin does.**
  It holds the message for as long as the plugin wants, with a reason on its queue card, but only while the plugin's server runs: a server entry that failed to load lets the placeholder start a turn at once, and bb's orphan sweep releases a wait whose plugin stopped.
  Combined with the schedule, it adds only the card's reason for the moment between creation and deletion, at the cost of a server handler.
- **A schedule of days, as `bb thread spawn --send-at 7d` does.**
  It works the same, but a placeholder left behind by a failed deletion starts a turn when the days pass.
- **Recognizing the placeholder by its schedule too, and deleting it only while it is `scheduled` for 2999.**
  It rules out a message whose schedule has changed, but a rescheduled placeholder may become due for dispatch: the plugin would leave it in the queue to reach the agent instead of deleting it.
