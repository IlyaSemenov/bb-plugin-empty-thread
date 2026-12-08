# Decisions

## Environment

- [Creating the environment before the thread](environment/created-first.md): the project checkout's environment, or a new one with a user hold, ready before the thread joins it, rather than letting bb provision it with the first message.
- [Waiting for a created environment](environment/unlimited-wait.md): until bb reports a result, rather than up to a time limit.

## Thread

- [Holding the placeholder message](thread/placeholder.md): a schedule that never comes due, rather than a dispatch hook that waits or a schedule of days.

## UI

- [Showing bb's tooltips](ui/bb-tooltips.md): bb's tooltip component, vendored from its plugin registry, rather than the browser's `title` tooltips or a tooltip of the plugin's own.

## Writing a decision

- Write each decision in a file of its own under its topic directory, such as `decisions/environment/`, and list it in that topic's section of this index, above this one; add a topic only when none fits.
- Write in it the chosen design, the alternatives it weighs, and their costs.
- Mention another project only when its design is an alternative that the decision weighs.
- Add readable code examples where they make the designs easier to compare.
- In a comment beside the code of a decision, state its reason in one clause; do not link the decision from the code.
