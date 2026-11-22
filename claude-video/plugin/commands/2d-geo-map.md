---
description: Make a 9:16 map explainer (satellite map, countries filled with their flags, camera flying between countries) from a prompt
argument-hint: <geography / country / flag topic, length, …>
---
Make a video in the **geo-map** style (satellite map explainer). Request:

$ARGUMENTS

If the request is empty, ask what the video is about and stop.

1. **Engine.** Use the current directory if its `package.json` has `"name": "claude-video"`; otherwise `cd "$CLAUDE_VIDEO_HOME"`.
   If neither works, stop and tell the user to clone the reelcraft repo and set `CLAUDE_VIDEO_HOME` to its `claude-video/` folder.
2. **Dependencies.** Run `bash scripts/setup.sh` and fix what it reports. Ask before installing system tools (node, pnpm, ffmpeg).
   Missing ElevenLabs keys only block step 5 of the workflow, so carry on and mention them at the checkpoint.
3. **Workflow.** Read `.claude/skills/papercut-video/SKILL.md` (the `papercut-video` skill) and follow it end to end with
   style preset `geo-map`; its "Geo-map style" section applies. Pick the slug from the topic. Run `pnpm geo` before the
   storyboard. Keep the approval
   checkpoint: no `pnpm tts` / `pnpm sfx` before the user approves.
