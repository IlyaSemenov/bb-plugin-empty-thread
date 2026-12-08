# Empty Thread for bb

Empty Thread is a plugin for [bb](https://getbb.app), an agentic IDE for running coding agents.
It creates a thread without sending a message to the agent, so you can work in the thread's environment on your own: edit files, run tests and development servers in its terminals, and review diffs.
Involve the agent only when you need it.

![The Create empty thread button in the New thread composer, the new thread in the sidebar, and its empty message box](screenshots/light.png)

## Install

```sh
bb plugin install empty-thread
```

Or install it from its page on the [bb plugin marketplace](https://getbb.app/marketplace/empty-thread).

Empty Thread requires bb 0.51 or newer.

## Usage

On the New thread screen, choose the project, machine, environment, branch, and model as for any thread, then click the **Create empty thread** button beside the voice input button.
bb opens the new thread, with its terminals, files, and diffs ready to use, and no agent turn starts.
Send the first message whenever you want the agent to join.

The button does not send the text you typed in the New thread composer: it stays there, and the new thread opens with an empty message box.

- **Project checkout**: the thread works in the project's checkout, together with the other threads there.
  Once bb uses the checkout, choosing another branch fails: keep the current branch, or choose a worktree.
- **Worktree** on a new branch: the plugin creates the worktree first, which takes as long as its setup, and then opens the thread.
  The worktree stays until you delete it, with `bb environment delete <id>`: archiving or deleting the thread keeps it, unlike a worktree that bb creates for a thread's first message.
  [get-bb/bb#9065](https://github.com/get-bb/bb/issues/9065) asks bb to let such a worktree go away with its last thread.
  Its branch is named after its environment id.
  If the bb window reloads or closes while the worktree is being set up, no thread opens, but its environment stays, whether the setup succeeds or fails.
  If you don't need it, find it with `bb environment list --project <project id> --held-by user` and delete it once its status is `ready` or `error`.
- **Existing worktree** (under Worktree), or **Reuse**: the thread joins that worktree or environment, with its files and branch.

Some environment providers cannot set up an environment before a thread exists: choose a worktree or reuse an environment instead.

The thread starts with the model and reasoning level you chose.
The other settings in its message box open with the thread defaults, so they may differ from what you chose.
Before you send the first message, check the permission mode and, if your model offers Fast mode, its setting in the model picker.

Creating a thread on a new machine is not supported.

If bb shows that it could not finish the thread, or the thread keeps a scheduled "Empty thread" message, check its queue with `bb thread queue list <thread id> --json`.
Continue only if exactly one message has the `originPluginId` `"empty-thread"` and only the text "Empty thread", and that message's `state` is `scheduled`, `queued`, or `waiting`: this is the placeholder.
Store the thread's model with `bb thread update <thread id> --model <model>`, adding `--reasoning-level <level>` if you chose one.
Then delete the placeholder with `bb thread queue delete <thread id> <message id>`.
