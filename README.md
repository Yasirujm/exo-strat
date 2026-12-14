# Exo Strat

A private strategy planner for Valorant teams. Plan rounds on the real map, with agents, utility,
routes and timings, and keep every strat in one library your whole team shares.

## What it does

- **Plan on the map.** Every competitive map, with callout names, zoom and pan, a flipped
  defender's view and an optional dark map style.
- **Agents and utility to scale.** Drag agents and abilities onto the map. Smokes, walls, mollies,
  recon and flashes show their approximate real area, and can be moved, resized and rotated.
- **Draw the plan.** Pen, lines, arrows, shapes, text and markers (spike, danger, timings and more),
  with undo/redo and keyboard shortcuts.
- **Phases.** Split a round into steps (setup, execute, post-plant) and play through them: agents
  animate from one position to the next.
- **Lineups.** Mark where to stand and where to aim, which ability to throw, how to throw it, and
  add a screenshot.
- **Notes.** Markdown notes for each strat and each phase.
- **Shared team library.** Search and filter by map, side and tag. Changes save automatically and
  everyone in the team sees them, including who edited what last.
- **Share and export.** Send a team link, create a read-only public link for one strat, or export
  PNG images and `.json` files.

## How teams work

Exo Strat is invite-only. An admin creates each team and gets a team code to share privately.
Players join with that code and a display name: no account, email or password needed. Each team
sees only its own strats, and the admin can remove a member or issue a new code at any time.

## Built with

Next.js, React, TypeScript, Tailwind CSS, Konva and Supabase.

## Legal

Exo Strat was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot
Games. Riot Games does not endorse or sponsor this project. Game data and images come from
[valorant-api.com](https://valorant-api.com).
